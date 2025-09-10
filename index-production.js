const { GoogleGenerativeAI } = require('@google/generative-ai');
const { Resend } = require('resend');
const cron = require('node-cron');
const csv = require('csv-parser');
const createCsvWriter = require('csv-writer').createObjectCsvWriter;
const fs = require('fs-extra');
const path = require('path');
require('dotenv').config();

// Production configuration
const PRODUCTION_CONFIG = {
  // Environment
  NODE_ENV: process.env.NODE_ENV || 'development',
  
  // Email settings
  dailyEmailLimit: parseInt(process.env.DAILY_EMAIL_LIMIT) || 10,
  monthlyEmailLimit: parseInt(process.env.MONTHLY_EMAIL_LIMIT) || 2500, // Leave buffer from 3000
  emailDelayMs: parseInt(process.env.EMAIL_DELAY_MS) || 30000, // 30 seconds between emails
  retryAttempts: parseInt(process.env.RETRY_ATTEMPTS) || 3,
  retryDelayMs: parseInt(process.env.RETRY_DELAY_MS) || 5000,
  
  // Follow-up settings
  followUpDelayDays: parseInt(process.env.FOLLOW_UP_DELAY_DAYS) || 7,
  maxFollowUps: parseInt(process.env.MAX_FOLLOW_UPS) || 2,
  
  // Rate limiting
  maxEmailsPerHour: parseInt(process.env.MAX_EMAILS_PER_HOUR) || 5,
  
  // Monitoring
  healthCheckInterval: parseInt(process.env.HEALTH_CHECK_INTERVAL) || 3600000, // 1 hour
  
  // Email content
  calLink: process.env.CAL_LINK || 'https://cal.com/kawacu-kent-vnfqcr/15min',
  fromEmail: process.env.FROM_EMAIL || 'onboarding@resend.dev',
  fromName: process.env.FROM_NAME || 'Kawacu Kennedy',
  
  // Colors for email template
  colors: {
    primary: '#0A2540',
    secondary: '#005F73',
    accent: '#94A3B8'
  }
};

// Initialize services
let genAI, resend;
let emailsSentToday = 0;
let emailsSentThisMonth = 0;
let emailsSentThisHour = 0;
let lastHourReset = Date.now();
let systemHealth = {
  status: 'unknown',
  lastCheck: null,
  geminiAI: 'unknown',
  resendAPI: 'unknown',
  prospects: 0,
  errors: []
};

// Initialize AI and email services
function initializeServices() {
  try {
    // Initialize Gemini AI
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY not found in environment');
    }
    genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    console.log('✅ Gemini AI initialized');

    // Initialize Resend
    if (!process.env.RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY not found in environment');
    }
    resend = new Resend(process.env.RESEND_API_KEY);
    console.log('✅ Resend API initialized');

    return true;
  } catch (error) {
    console.error('❌ Service initialization failed:', error.message);
    systemHealth.errors.push({
      type: 'initialization',
      message: error.message,
      timestamp: new Date().toISOString()
    });
    return false;
  }
}

// File paths
const PATHS = {
  prospects: path.join(__dirname, 'data', 'prospects.csv'),
  logs: path.join(__dirname, 'data', 'email_logs.csv'),
  sent: path.join(__dirname, 'data', 'sent_prospects.csv'),
  followUps: path.join(__dirname, 'data', 'follow_ups.csv'),
  stats: path.join(__dirname, 'data', 'daily_stats.csv'),
  health: path.join(__dirname, 'data', 'health_checks.csv'),
  errors: path.join(__dirname, 'data', 'error_logs.csv')
};

// Health check system
async function performHealthCheck() {
  console.log('🔍 Performing system health check...');
  
  const health = {
    timestamp: new Date().toISOString(),
    status: 'healthy',
    geminiAI: 'unknown',
    resendAPI: 'unknown',
    prospects: 0,
    emailsSentToday: emailsSentToday,
    emailsRemainingToday: Math.max(0, PRODUCTION_CONFIG.dailyEmailLimit - emailsSentToday),
    errors: []
  };

  try {
    // Test Gemini AI
    const testProspect = {
      name: 'Health Check',
      company: 'Test Company',
      industry: 'Technology',
      role: 'Manager'
    };
    
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
    await model.generateContent('Write a brief hello message.');
    health.geminiAI = 'healthy';
    console.log('✅ Gemini AI health check passed');
  } catch (error) {
    health.geminiAI = 'unhealthy';
    health.errors.push('Gemini AI: ' + error.message);
    console.log('❌ Gemini AI health check failed:', error.message);
  }

  try {
    // Test Resend API
    const domains = await resend.domains.list();
    health.resendAPI = 'healthy';
    console.log('✅ Resend API health check passed');
  } catch (error) {
    health.resendAPI = 'unhealthy';
    health.errors.push('Resend API: ' + error.message);
    console.log('❌ Resend API health check failed:', error.message);
  }

  try {
    // Check prospects
    const prospects = await loadProspects();
    health.prospects = prospects.length;
    console.log(`✅ Prospects loaded: ${prospects.length}`);
  } catch (error) {
    health.errors.push('Prospects: ' + error.message);
    console.log('❌ Prospects loading failed:', error.message);
  }

  // Determine overall health
  if (health.errors.length > 0) {
    health.status = 'unhealthy';
  }

  systemHealth = health;
  
  // Log health check
  await logHealthCheck(health);
  
  console.log(`🎯 System health: ${health.status.toUpperCase()}`);
  return health;
}

// Rate limiting check
function checkRateLimit() {
  const now = Date.now();
  
  // Reset hourly counter
  if (now - lastHourReset > 3600000) { // 1 hour
    emailsSentThisHour = 0;
    lastHourReset = now;
  }
  
  // Check limits
  if (emailsSentToday >= PRODUCTION_CONFIG.dailyEmailLimit) {
    return { allowed: false, reason: 'Daily limit reached' };
  }
  
  if (emailsSentThisMonth >= PRODUCTION_CONFIG.monthlyEmailLimit) {
    return { allowed: false, reason: 'Monthly limit reached' };
  }
  
  if (emailsSentThisHour >= PRODUCTION_CONFIG.maxEmailsPerHour) {
    return { allowed: false, reason: 'Hourly rate limit reached' };
  }
  
  return { allowed: true };
}

// Enhanced data directory initialization
async function initializeDataDirectory() {
  await fs.ensureDir(path.join(__dirname, 'data'));
  
  const csvConfigs = [
    {
      path: PATHS.logs,
      headers: [
        { id: 'timestamp', title: 'Timestamp' },
        { id: 'email', title: 'Email' },
        { id: 'name', title: 'Name' },
        { id: 'company', title: 'Company' },
        { id: 'status', title: 'Status' },
        { id: 'subject', title: 'Subject' },
        { id: 'error', title: 'Error' },
        { id: 'provider', title: 'Email Provider' },
        { id: 'messageId', title: 'Message ID' },
        { id: 'deliveryTime', title: 'Delivery Time (ms)' }
      ]
    },
    {
      path: PATHS.sent,
      headers: [
        { id: 'email', title: 'Email' },
        { id: 'name', title: 'Name' },
        { id: 'company', title: 'Company' },
        { id: 'sentAt', title: 'Sent At' },
        { id: 'followUpDue', title: 'Follow Up Due' },
        { id: 'followUpsSent', title: 'Follow Ups Sent' }
      ]
    },
    {
      path: PATHS.stats,
      headers: [
        { id: 'date', title: 'Date' },
        { id: 'emailsSent', title: 'Emails Sent' },
        { id: 'emailsFailed', title: 'Emails Failed' },
        { id: 'successRate', title: 'Success Rate' },
        { id: 'avgDeliveryTime', title: 'Avg Delivery Time (ms)' }
      ]
    },
    {
      path: PATHS.health,
      headers: [
        { id: 'timestamp', title: 'Timestamp' },
        { id: 'status', title: 'Overall Status' },
        { id: 'geminiAI', title: 'Gemini AI Status' },
        { id: 'resendAPI', title: 'Resend API Status' },
        { id: 'prospects', title: 'Prospects Count' },
        { id: 'emailsToday', title: 'Emails Sent Today' },
        { id: 'errors', title: 'Errors' }
      ]
    },
    {
      path: PATHS.errors,
      headers: [
        { id: 'timestamp', title: 'Timestamp' },
        { id: 'type', title: 'Error Type' },
        { id: 'message', title: 'Error Message' },
        { id: 'prospect', title: 'Prospect Email' },
        { id: 'stack', title: 'Stack Trace' }
      ]
    }
  ];

  for (const config of csvConfigs) {
    if (!await fs.pathExists(config.path)) {
      const writer = createCsvWriter({
        path: config.path,
        header: config.headers
      });
      await writer.writeRecords([]);
      console.log(`✅ Created ${path.basename(config.path)}`);
    }
  }
}

// Enhanced prospect validation
function validateProspect(prospect) {
  const errors = [];
  
  if (!prospect.name || prospect.name.trim().length < 2) {
    errors.push('Invalid name');
  }
  
  if (!prospect.email || !prospect.email.includes('@') || prospect.email.length < 5) {
    errors.push('Invalid email');
  }
  
  if (!prospect.company || prospect.company.trim().length < 2) {
    errors.push('Invalid company');
  }
  
  // Check for common test/fake emails
  const suspiciousPatterns = [
    /test@/i,
    /example@/i,
    /fake@/i,
    /dummy@/i,
    /noreply@/i
  ];
  
  if (suspiciousPatterns.some(pattern => pattern.test(prospect.email))) {
    errors.push('Suspicious email pattern');
  }
  
  return {
    valid: errors.length === 0,
    errors: errors
  };
}

// Enhanced prospect loading with validation
async function loadProspects() {
  console.log('📂 Loading and validating prospects...');
  
  if (!await fs.pathExists(PATHS.prospects)) {
    throw new Error(`Prospects file not found: ${PATHS.prospects}`);
  }

  const prospects = [];
  const errors = [];
  
  return new Promise((resolve, reject) => {
    fs.createReadStream(PATHS.prospects)
      .pipe(csv())
      .on('data', (data) => {
        const prospect = {
          name: data.name?.trim(),
          email: data.email?.trim().toLowerCase(),
          company: data.company?.trim(),
          industry: data.industry?.trim() || 'Technology',
          role: data.role?.trim() || 'Decision Maker'
        };
        
        const validation = validateProspect(prospect);
        if (validation.valid) {
          prospects.push(prospect);
        } else {
          errors.push({
            prospect: prospect.email,
            errors: validation.errors
          });
        }
      })
      .on('end', () => {
        console.log(`✅ Loaded ${prospects.length} valid prospects`);
        if (errors.length > 0) {
          console.log(`⚠️  Skipped ${errors.length} invalid prospects`);
          errors.forEach(error => {
            console.log(`   • ${error.prospect}: ${error.errors.join(', ')}`);
          });
        }
        resolve(prospects);
      })
      .on('error', (error) => {
        console.error('❌ Error loading prospects:', error);
        reject(error);
      });
  });
}

// Enhanced duplicate detection
async function getUnsentProspects() {
  const allProspects = await loadProspects();
  
  if (!await fs.pathExists(PATHS.sent)) {
    return allProspects;
  }

  const sentEmails = new Set();
  
  return new Promise((resolve, reject) => {
    fs.createReadStream(PATHS.sent)
      .pipe(csv())
      .on('data', (data) => {
        if (data.email) {
          sentEmails.add(data.email.toLowerCase());
        }
      })
      .on('end', () => {
        const unsentProspects = allProspects.filter(
          prospect => !sentEmails.has(prospect.email.toLowerCase())
        );
        console.log(`📊 Found ${unsentProspects.length} unsent prospects (${allProspects.length - unsentProspects.length} already sent)`);
        resolve(unsentProspects);
      })
      .on('error', reject);
  });
}

// Enhanced message generation with error handling
async function generateMessage(prospect) {
  console.log(`🤖 Generating message for ${prospect.name} at ${prospect.company}...`);
  
  const prompt = `Write a professional, personalized cold email for Kawacu Kennedy, CEO of OptiServe AI, a software development and business automation company.

Recipient Details:
- Name: ${prospect.name}
- Company: ${prospect.company}
- Industry: ${prospect.industry}
- Role: ${prospect.role}

Requirements:
- Professional and respectful tone
- Brief and personalized (under 120 words)
- Show genuine interest in their company
- Mention Kawacu's expertise in AI-powered business automation, software development, and growth solutions
- Include a clear value proposition
- End with a soft call to action for a brief call
- Don't use placeholder text or [brackets]
- Don't be overly salesy or pushy
- Sound authentic and human

Focus on how OptiServe AI can help with technology solutions, AI automation, or business growth for ${prospect.company} specifically.

Return only the email body text, no subject line.`;

  try {
    const startTime = Date.now();
    const model = genAI.getGenerativeModel({ 
      model: "gemini-1.5-flash",
      generationConfig: {
        temperature: 0.7,
        topK: 40,
        topP: 0.95,
        maxOutputTokens: 200,
      }
    });
    
    const result = await model.generateContent(prompt);
    const message = result.response.text().trim();
    const generationTime = Date.now() - startTime;
    
    console.log(`✅ Generated message (${generationTime}ms)`);
    return message;
  } catch (error) {
    console.error(`❌ Message generation failed for ${prospect.name}:`, error.message);
    await logError('message_generation', error, prospect.email);
    throw error;
  }
}

// Enhanced email sending with comprehensive tracking
async function sendEmail(to, subject, body, prospect, isFollowUp = false) {
  const startTime = Date.now();
  console.log(`📧 Sending ${isFollowUp ? 'follow-up ' : ''}email to ${to}...`);
  
  // Check rate limits
  const rateLimitCheck = checkRateLimit();
  if (!rateLimitCheck.allowed) {
    throw new Error(`Rate limit exceeded: ${rateLimitCheck.reason}`);
  }
  
  const emailBody = `${body}

---

Ready to discuss how I can help ${prospect.company}?
Book a 15-minute call: https://cal.com/kawacu-kent-vnfqcr/15min

Best regards,
Kawacu Kennedy, CEO
OptiServe AI`;

  const htmlBody = `
    <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; color: ${PRODUCTION_CONFIG.colors.primary}; line-height: 1.6;">
      <div style="background: linear-gradient(135deg, ${PRODUCTION_CONFIG.colors.primary} 0%, ${PRODUCTION_CONFIG.colors.secondary} 100%); padding: 25px; text-align: center;">
        <h2 style="color: white; margin: 0; font-weight: 300; font-size: 24px;">Business Development</h2>
        <p style="color: rgba(255,255,255,0.8); margin: 8px 0 0 0; font-size: 14px;">Software Development & Business Automation</p>
      </div>
      <div style="padding: 35px; background: #f8f9fa;">
        <div style="white-space: pre-line; margin-bottom: 30px; font-size: 16px; color: #333;">${emailBody.replace(/\n/g, '<br>')}</div>
        <div style="text-align: center; padding: 25px; background: white; border-radius: 10px; border-left: 5px solid ${PRODUCTION_CONFIG.colors.accent}; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
          <p style="margin: 0 0 18px 0; color: ${PRODUCTION_CONFIG.colors.secondary}; font-weight: 500; font-size: 16px;">Ready to discuss how I can help ${prospect.company}?</p>
          <a href="https://cal.com/kawacu-kent-vnfqcr/15min" style="display: inline-block; background: ${PRODUCTION_CONFIG.colors.secondary}; color: white; padding: 16px 32px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px; transition: background-color 0.3s;">Book a 15-Minute Call</a>
        </div>
      </div>
      <div style="text-align: center; padding: 25px; color: ${PRODUCTION_CONFIG.colors.accent}; font-size: 13px; border-top: 1px solid #eee;">
        <p style="margin: 0 0 5px 0;"><strong>Kawacu Kennedy</strong></p>
        <p style="margin: 0; color: #666;">CEO | OptiServe AI</p>
        <p style="margin: 10px 0 0 0; font-size: 11px; color: #999;">Powered by Resend & Gemini AI</p>
      </div>
    </div>
  `;

  let lastError;
  let messageId = null;
  
  for (let attempt = 1; attempt <= PRODUCTION_CONFIG.retryAttempts; attempt++) {
    try {
      const data = await resend.emails.send({
        from: `${PRODUCTION_CONFIG.fromName} <${PRODUCTION_CONFIG.fromEmail}>`,
        to: [to],
        subject: subject,
        text: emailBody,
        html: htmlBody,
      });
      
      if (data && data.id) {
        messageId = data.id;
        const deliveryTime = Date.now() - startTime;
        
        console.log(`✅ Email sent successfully (${deliveryTime}ms, attempt ${attempt})`);
        console.log(`📨 Message ID: ${messageId}`);
        
        // Update counters
        emailsSentToday++;
        emailsSentThisMonth++;
        emailsSentThisHour++;
        
        // Log successful send
        await logEmailActivity(prospect, 'sent', subject, null, isFollowUp, messageId, deliveryTime);
        return { success: true, messageId, deliveryTime };
        
      } else {
        throw new Error('No message ID returned from Resend');
      }
      
    } catch (error) {
      lastError = error;
      console.error(`❌ Attempt ${attempt} failed: ${error.message}`);
      
      if (attempt < PRODUCTION_CONFIG.retryAttempts) {
        const delay = PRODUCTION_CONFIG.retryDelayMs * attempt; // Exponential backoff
        console.log(`⏳ Retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }
  
  // Log failed send after all retries
  const deliveryTime = Date.now() - startTime;
  await logEmailActivity(prospect, 'failed', subject, lastError.message, isFollowUp, null, deliveryTime);
  await logError('email_sending', lastError, prospect.email);
  throw lastError;
}

// Enhanced logging functions
async function logEmailActivity(prospect, status, subject, error = null, isFollowUp = false, messageId = null, deliveryTime = null) {
  const logWriter = createCsvWriter({
    path: PATHS.logs,
    header: [
      { id: 'timestamp', title: 'Timestamp' },
      { id: 'email', title: 'Email' },
      { id: 'name', title: 'Name' },
      { id: 'company', title: 'Company' },
      { id: 'status', title: 'Status' },
      { id: 'subject', title: 'Subject' },
      { id: 'error', title: 'Error' },
      { id: 'provider', title: 'Email Provider' },
      { id: 'messageId', title: 'Message ID' },
      { id: 'deliveryTime', title: 'Delivery Time (ms)' }
    ],
    append: true
  });

  const record = {
    timestamp: new Date().toISOString(),
    email: prospect.email,
    name: prospect.name,
    company: prospect.company,
    status,
    subject: subject || '',
    error: error || '',
    provider: 'Resend',
    messageId: messageId || '',
    deliveryTime: deliveryTime || ''
  };

  await logWriter.writeRecords([record]);

  // Update sent prospects if successful
  if (status === 'sent' && !isFollowUp) {
    const sentWriter = createCsvWriter({
      path: PATHS.sent,
      header: [
        { id: 'email', title: 'Email' },
        { id: 'name', title: 'Name' },
        { id: 'company', title: 'Company' },
        { id: 'sentAt', title: 'Sent At' },
        { id: 'followUpDue', title: 'Follow Up Due' },
        { id: 'followUpsSent', title: 'Follow Ups Sent' }
      ],
      append: true
    });

    const followUpDate = new Date();
    followUpDate.setDate(followUpDate.getDate() + PRODUCTION_CONFIG.followUpDelayDays);

    await sentWriter.writeRecords([{
      email: prospect.email,
      name: prospect.name,
      company: prospect.company,
      sentAt: new Date().toISOString(),
      followUpDue: followUpDate.toISOString(),
      followUpsSent: 0
    }]);
  }
}

async function logError(type, error, prospectEmail = null) {
  const errorWriter = createCsvWriter({
    path: PATHS.errors,
    header: [
      { id: 'timestamp', title: 'Timestamp' },
      { id: 'type', title: 'Error Type' },
      { id: 'message', title: 'Error Message' },
      { id: 'prospect', title: 'Prospect Email' },
      { id: 'stack', title: 'Stack Trace' }
    ],
    append: true
  });

  await errorWriter.writeRecords([{
    timestamp: new Date().toISOString(),
    type,
    message: error.message,
    prospect: prospectEmail || '',
    stack: error.stack || ''
  }]);
}

async function logHealthCheck(health) {
  const healthWriter = createCsvWriter({
    path: PATHS.health,
    header: [
      { id: 'timestamp', title: 'Timestamp' },
      { id: 'status', title: 'Overall Status' },
      { id: 'geminiAI', title: 'Gemini AI Status' },
      { id: 'resendAPI', title: 'Resend API Status' },
      { id: 'prospects', title: 'Prospects Count' },
      { id: 'emailsToday', title: 'Emails Sent Today' },
      { id: 'errors', title: 'Errors' }
    ],
    append: true
  });

  await healthWriter.writeRecords([{
    timestamp: health.timestamp,
    status: health.status,
    geminiAI: health.geminiAI,
    resendAPI: health.resendAPI,
    prospects: health.prospects,
    emailsToday: health.emailsSentToday,
    errors: health.errors.join('; ')
  }]);
}

// Main daily job with comprehensive error handling
async function dailyJob() {
  console.log('\n🚀 Starting daily email automation job...');
  console.log(`📅 Date: ${new Date().toLocaleString()}`);
  console.log(`🔧 Environment: ${PRODUCTION_CONFIG.NODE_ENV}`);
  
  const jobStartTime = Date.now();
  let emailsSent = 0;
  let emailsFailed = 0;
  const deliveryTimes = [];
  
  try {
    // Initialize data directory
    await initializeDataDirectory();
    
    // Perform health check
    const health = await performHealthCheck();
    if (health.status === 'unhealthy') {
      console.log('❌ System health check failed, aborting job');
      return;
    }
    
    // Check daily limits
    if (emailsSentToday >= PRODUCTION_CONFIG.dailyEmailLimit) {
      console.log('⏭️  Daily email limit reached, skipping job');
      return;
    }
    
    // Get unsent prospects
    const unsentProspects = await getUnsentProspects();
    const remainingQuota = PRODUCTION_CONFIG.dailyEmailLimit - emailsSentToday;
    const prospectsToSend = unsentProspects.slice(0, remainingQuota);
    
    console.log(`📊 Processing ${prospectsToSend.length} prospects (${remainingQuota} remaining quota)`);
    
    if (prospectsToSend.length === 0) {
      console.log('✅ No prospects to email today');
      return;
    }
    
    // Process each prospect
    for (let i = 0; i < prospectsToSend.length; i++) {
      const prospect = prospectsToSend[i];
      console.log(`\n👤 [${i + 1}/${prospectsToSend.length}] Processing: ${prospect.name} at ${prospect.company}`);
      
      try {
        // Generate personalized message
        const message = await generateMessage(prospect);
        const subject = `Partnership opportunity - ${prospect.company}`;
        
        // Send email
        const result = await sendEmail(prospect.email, subject, message, prospect);
        
        if (result.success) {
          emailsSent++;
          deliveryTimes.push(result.deliveryTime);
          console.log(`✅ Email sent to ${prospect.name}`);
        }
        
        // Delay between emails (production safety)
        if (i < prospectsToSend.length - 1) {
          const delaySeconds = PRODUCTION_CONFIG.emailDelayMs / 1000;
          console.log(`⏳ Waiting ${delaySeconds} seconds before next email...`);
          await new Promise(resolve => setTimeout(resolve, PRODUCTION_CONFIG.emailDelayMs));
        }
        
      } catch (error) {
        emailsFailed++;
        console.error(`❌ Failed to send email to ${prospect.name}: ${error.message}`);
        continue;
      }
    }
    
    // Calculate statistics
    const jobDuration = Date.now() - jobStartTime;
    const successRate = emailsSent / (emailsSent + emailsFailed) * 100;
    const avgDeliveryTime = deliveryTimes.length > 0 ? 
      deliveryTimes.reduce((a, b) => a + b, 0) / deliveryTimes.length : 0;
    
    // Log daily statistics
    await logDailyStats(emailsSent, emailsFailed, successRate, avgDeliveryTime);
    
    // Job summary
    console.log('\n✅ Daily email job completed');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`📈 Emails sent: ${emailsSent}`);
    console.log(`❌ Emails failed: ${emailsFailed}`);
    console.log(`📊 Success rate: ${successRate.toFixed(1)}%`);
    console.log(`⚡ Avg delivery time: ${avgDeliveryTime.toFixed(0)}ms`);
    console.log(`⏱️  Total job time: ${(jobDuration / 1000).toFixed(1)}s`);
    console.log(`📅 Emails sent today: ${emailsSentToday}/${PRODUCTION_CONFIG.dailyEmailLimit}`);
    
  } catch (error) {
    console.error('❌ Daily job failed:', error.message);
    await logError('daily_job', error);
  }
}

async function logDailyStats(sent, failed, successRate, avgDeliveryTime) {
  const statsWriter = createCsvWriter({
    path: PATHS.stats,
    header: [
      { id: 'date', title: 'Date' },
      { id: 'emailsSent', title: 'Emails Sent' },
      { id: 'emailsFailed', title: 'Emails Failed' },
      { id: 'successRate', title: 'Success Rate' },
      { id: 'avgDeliveryTime', title: 'Avg Delivery Time (ms)' }
    ],
    append: true
  });

  await statsWriter.writeRecords([{
    date: new Date().toISOString().split('T')[0],
    emailsSent: sent,
    emailsFailed: failed,
    successRate: successRate.toFixed(1),
    avgDeliveryTime: avgDeliveryTime.toFixed(0)
  }]);
}

// Production status and management functions
async function getProductionStatus() {
  await performHealthCheck();
  
  const unsentProspects = await getUnsentProspects();
  
  return {
    system: systemHealth,
    limits: {
      dailyLimit: PRODUCTION_CONFIG.dailyEmailLimit,
      dailySent: emailsSentToday,
      dailyRemaining: Math.max(0, PRODUCTION_CONFIG.dailyEmailLimit - emailsSentToday),
      monthlyLimit: PRODUCTION_CONFIG.monthlyEmailLimit,
      monthlySent: emailsSentThisMonth,
      monthlyRemaining: Math.max(0, PRODUCTION_CONFIG.monthlyEmailLimit - emailsSentThisMonth)
    },
    prospects: {
      total: (await loadProspects()).length,
      unsent: unsentProspects.length,
      sent: (await loadProspects()).length - unsentProspects.length
    },
    config: {
      environment: PRODUCTION_CONFIG.NODE_ENV,
      emailDelay: PRODUCTION_CONFIG.emailDelayMs / 1000 + 's',
      followUpDelay: PRODUCTION_CONFIG.followUpDelayDays + ' days',
      retryAttempts: PRODUCTION_CONFIG.retryAttempts
    }
  };
}

// Schedule daily job
console.log('⏰ Scheduling daily email job for 10:00 AM EST...');
cron.schedule('0 10 * * *', dailyJob, {
  timezone: "America/New_York"
});

// Schedule health checks
console.log('🔍 Scheduling hourly health checks...');
cron.schedule('0 * * * *', performHealthCheck, {
  timezone: "America/New_York"
});

// Initialize on startup
async function startProductionAgent() {
  console.log('\n🎯 PRODUCTION EMAIL AUTOMATION AGENT STARTING...');
  console.log('================================================');
  
  const initialized = initializeServices();
  if (!initialized) {
    console.error('❌ Failed to initialize services, exiting...');
    process.exit(1);
  }
  
  await initializeDataDirectory();
  await performHealthCheck();
  
  console.log('\n✅ Production agent initialized successfully!');
  console.log('📅 Daily emails scheduled for 10:00 AM EST');
  console.log('🔍 Health checks scheduled hourly');
  console.log('📊 All activities logged to data/ directory');
  console.log('\n🎯 Agent is LIVE and ready for production! 🚀\n');
}

// Export functions
module.exports = {
  // Core functions
  dailyJob,
  generateMessage,
  sendEmail,
  loadProspects,
  getUnsentProspects,
  
  // Management functions  
  performHealthCheck,
  getProductionStatus,
  checkRateLimit,
  
  // Logging functions
  logEmailActivity,
  logError,
  logHealthCheck,
  
  // Configuration
  PRODUCTION_CONFIG,
  PATHS
};

// If this file is run directly, start the production agent
if (require.main === module) {
  startProductionAgent().catch(console.error);
}
