const { GoogleGenerativeAI } = require('@google/generative-ai');
const { Resend } = require('resend');
const cron = require('node-cron');
const csv = require('csv-parser');
const createCsvWriter = require('csv-writer').createObjectCsvWriter;
const fs = require('fs-extra');
const path = require('path');
require('dotenv').config();

// Initialize services
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
let resend;

// Initialize Resend
function initializeResend() {
  if (!process.env.RESEND_API_KEY) {
    console.log('❌ RESEND_API_KEY not found in .env file');
    return false;
  }
  
  resend = new Resend(process.env.RESEND_API_KEY);
  console.log('✅ Resend email service initialized');
  return true;
}

// Configuration
const CONFIG = {
  colors: {
    primary: '#2D5A87',    // Professional blue
    secondary: '#4A90A4',  // Lighter blue
    accent: '#87CEEB',     // Light sky blue
    background: '#F8FBFF', // Very light blue
    text: '#2C3E50'        // Dark blue-gray
  },
  calLink: process.env.CAL_LINK || 'https://cal.com/kawacu-kent-vnfqcr/15min',
  dailyEmailCount: 10,
  followUpDelayDays: 7,
  retryAttempts: 3,
  retryDelay: 5000,
  fromEmail: process.env.FROM_EMAIL || 'onboarding@resend.dev',
  fromName: process.env.FROM_NAME || 'Kawacu Kennedy',
  companyName: 'OptiServe AI'
};

// File paths
const PATHS = {
  prospects: path.join(__dirname, 'data', 'medspa-prospects.csv'),
  logs: path.join(__dirname, 'data', 'medspa-email-logs.csv'),
  sent: path.join(__dirname, 'data', 'medspa-sent.csv'),
  followUps: path.join(__dirname, 'data', 'medspa-followups.csv')
};

// Ensure data directory exists
async function initializeDataDirectory() {
  await fs.ensureDir(path.join(__dirname, 'data'));
  
  // Create sample med-spa prospects file if it doesn't exist
  if (!await fs.pathExists(PATHS.prospects)) {
    const sampleProspects = `first_name,clinic_name,email,city,state,services
Sarah,Glow Med Spa,sarah@glowmedspa.com,Austin,TX,"Botox, Fillers, Facials"
Michael,Rejuvenate Clinic,michael@rejuvenateclinic.com,Dallas,TX,"CoolSculpting, Laser, IPL"
Jennifer,Beauty & Wellness Center,jennifer@beautywellness.com,Houston,TX,"Anti-aging, Skin treatments"
David,Luxe Aesthetics,david@luxeaesthetics.com,San Antonio,TX,"Medical facials, Injectables"
Lisa,Pure Radiance Spa,lisa@pureradiance.com,Plano,TX,"Hydrafacial, Chemical peels"`;
    
    await fs.writeFile(PATHS.prospects, sampleProspects);
    console.log('✅ Created sample med-spa prospects file');
  }

  // Initialize log files
  const logFiles = [
    { path: PATHS.logs, headers: ['timestamp', 'email', 'first_name', 'clinic_name', 'status', 'subject', 'error'] },
    { path: PATHS.sent, headers: ['email', 'first_name', 'clinic_name', 'sent_at', 'follow_up_due'] },
    { path: PATHS.followUps, headers: ['email', 'first_name', 'clinic_name', 'original_sent', 'followup_sent'] }
  ];

  for (const logFile of logFiles) {
    if (!await fs.pathExists(logFile.path)) {
      const writer = createCsvWriter({
        path: logFile.path,
        header: logFile.headers.map(h => ({ id: h, title: h.replace(/_/g, ' ').toUpperCase() }))
      });
      await writer.writeRecords([]);
    }
  }
}

/**
 * Load med-spa prospects from CSV
 */
async function loadMedSpaProspects() {
  console.log('📂 Loading med-spa prospects...');
  
  if (!await fs.pathExists(PATHS.prospects)) {
    console.error('❌ Med-spa prospects file not found at:', PATHS.prospects);
    return [];
  }

  const prospects = [];
  
  return new Promise((resolve, reject) => {
    fs.createReadStream(PATHS.prospects)
      .pipe(csv())
      .on('data', (data) => {
        if (data.first_name && data.email && data.clinic_name) {
          prospects.push({
            firstName: data.first_name?.trim(),
            clinicName: data.clinic_name?.trim(),
            email: data.email?.trim().toLowerCase(),
            city: data.city?.trim() || '',
            state: data.state?.trim() || '',
            services: data.services?.trim() || 'aesthetic treatments'
          });
        }
      })
      .on('end', () => {
        console.log(`✅ Loaded ${prospects.length} med-spa prospects`);
        resolve(prospects);
      })
      .on('error', reject);
  });
}

/**
 * Get unsent prospects
 */
async function getUnsentMedSpaProspects() {
  const allProspects = await loadMedSpaProspects();
  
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
        console.log(`📊 Found ${unsentProspects.length} unsent med-spa prospects`);
        resolve(unsentProspects);
      })
      .on('error', reject);
  });
}

/**
 * Generate personalized message using the template
 */
async function generateMedSpaMessage(prospect) {
  console.log(`🤖 Generating personalized med-spa message for ${prospect.firstName} at ${prospect.clinicName}...`);
  
  // Use the provided template as base, but let AI enhance personalization
  const prompt = `You are writing an email for OptiServe AI, helping med-spas grow with AI-powered client engagement.

Recipient Details:
- First Name: ${prospect.firstName}
- Clinic Name: ${prospect.clinicName}
- Location: ${prospect.city}, ${prospect.state}
- Services: ${prospect.services}

Base Template:
"Hi {First_Name},

I've been looking into how med-spas like {Clinic_Name} can attract and retain more clients, and I wanted to introduce you to a solution that's making a difference. At OptiServe AI, we help med-spa businesses streamline bookings, improve client communication, and grow revenue with intelligent automation.

I'd love to show you how this could work for your clinic. You can book a quick personalized demo at a time that works best for you here: https://cal.com/kawacu-kent-vnfqcr/15min.

Looking forward to sharing how we can support {Clinic_Name}'s growth.

Best regards,
Kawacu Kennedy, CEO
OptiServe AI"

Instructions:
1. Use the template as the foundation
2. Replace {First_Name} with ${prospect.firstName}
3. Replace {Clinic_Name} with ${prospect.clinicName}
4. Add 1-2 sentences that show you understand their specific services or location
5. Keep it professional and focused on business growth
6. Don't mention specific pricing or make unrealistic promises
7. Keep the core message and CTA the same
8. Return only the email body, no subject line`;

  try {
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
    const result = await model.generateContent(prompt);
    
    const message = result.response.text().trim();
    console.log(`✅ Generated personalized message for ${prospect.firstName} at ${prospect.clinicName}`);
    return message;
  } catch (error) {
    console.error(`❌ Error generating message for ${prospect.firstName}:`, error.message);
    
    // Fallback to template if AI fails
    console.log('🔄 Using fallback template...');
    return `Hi ${prospect.firstName},

I've been looking into how med-spas like ${prospect.clinicName} can attract and retain more clients, and I wanted to introduce you to a solution that's making a difference. At OptiServe AI, we help med-spa businesses streamline bookings, improve client communication, and grow revenue with intelligent automation.

I'd love to show you how this could work for your clinic. You can book a quick personalized demo at a time that works best for you here: https://cal.com/kawacu-kent-vnfqcr/15min.

Looking forward to sharing how we can support ${prospect.clinicName}'s growth.

Best regards,
Kawacu Kennedy, CEO
OptiServe AI`;
  }
}

/**
 * Send beautifully designed med-spa email
 */
async function sendMedSpaEmail(prospect) {
  console.log(`📧 Sending med-spa email to ${prospect.firstName} at ${prospect.clinicName}...`);
  
  if (!resend) {
    const initialized = initializeResend();
    if (!initialized) {
      throw new Error('Resend not initialized');
    }
  }
  
  const message = await generateMedSpaMessage(prospect);
  const subject = `Helping ${prospect.clinicName} grow with AI-powered client engagement`;
  
  // Beautiful HTML email design
  const htmlBody = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>OptiServe AI - Med Spa Growth Solutions</title>
    </head>
    <body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f0f8ff;">
        <div style="max-width: 600px; margin: 0 auto; background-color: white;">
            
            <!-- Header -->
            <div style="background: linear-gradient(135deg, ${CONFIG.colors.primary} 0%, ${CONFIG.colors.secondary} 100%); padding: 40px 30px; text-align: center;">
                <h1 style="color: white; margin: 0; font-size: 28px; font-weight: 300; letter-spacing: 1px;">
                    OptiServe AI
                </h1>
                <p style="color: rgba(255,255,255,0.9); margin: 8px 0 0 0; font-size: 16px; font-weight: 300;">
                    AI-Powered Growth Solutions for Med Spas
                </p>
            </div>

            <!-- Main Content -->
            <div style="padding: 50px 40px; background-color: white;">
                
                <!-- Personalized Greeting -->
                <div style="margin-bottom: 40px;">
                    <h2 style="color: ${CONFIG.colors.primary}; font-size: 24px; margin: 0 0 10px 0; font-weight: 400;">
                        Hello ${prospect.firstName},
                    </h2>
                    <p style="color: ${CONFIG.colors.text}; font-size: 16px; line-height: 1.6; margin: 0;">
                        Growing ${prospect.clinicName} in today's competitive market
                    </p>
                </div>

                <!-- Message Content -->
                <div style="background-color: ${CONFIG.colors.background}; padding: 35px; border-radius: 12px; border-left: 5px solid ${CONFIG.colors.accent}; margin-bottom: 40px;">
                    <div style="color: ${CONFIG.colors.text}; font-size: 16px; line-height: 1.7; white-space: pre-line;">
                        ${message}
                    </div>
                </div>

                <!-- Call to Action -->
                <div style="text-align: center; margin: 50px 0;">
                    <div style="background: ${CONFIG.colors.background}; padding: 30px; border-radius: 12px;">
                        <h3 style="color: ${CONFIG.colors.primary}; margin: 0 0 20px 0; font-size: 20px; font-weight: 400;">
                            Ready to Accelerate ${prospect.clinicName}'s Growth?
                        </h3>
                        <p style="color: ${CONFIG.colors.text}; margin: 0 0 25px 0; font-size: 16px; line-height: 1.5;">
                            Book a personalized 15-minute demo to see how AI automation can transform your client engagement
                        </p>
                        <a href="${CONFIG.calLink}" style="display: inline-block; background: linear-gradient(135deg, ${CONFIG.colors.primary} 0%, ${CONFIG.colors.secondary} 100%); color: white; padding: 16px 35px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px; box-shadow: 0 4px 15px rgba(45, 90, 135, 0.3); transition: all 0.3s ease;">
                            📅 Schedule Free Demo
                        </a>
                        <p style="margin: 15px 0 0 0; font-size: 12px; color: #666;">
                            No commitment • 15 minutes • Personalized for ${prospect.clinicName}
                        </p>
                    </div>
                </div>

                <!-- Benefits Section -->
                <div style="margin: 40px 0;">
                    <h3 style="color: ${CONFIG.colors.primary}; font-size: 18px; margin: 0 0 20px 0;">
                        What Med Spas Are Achieving:
                    </h3>
                    <div style="display: flex; flex-wrap: wrap; gap: 15px;">
                        <div style="flex: 1; min-width: 250px; background: white; padding: 20px; border-radius: 8px; border: 2px solid ${CONFIG.colors.accent};">
                            <div style="color: ${CONFIG.colors.secondary}; font-size: 24px; margin-bottom: 8px;">📈</div>
                            <div style="color: ${CONFIG.colors.text}; font-size: 14px; font-weight: 600;">35% Increase</div>
                            <div style="color: #666; font-size: 13px;">in client bookings</div>
                        </div>
                        <div style="flex: 1; min-width: 250px; background: white; padding: 20px; border-radius: 8px; border: 2px solid ${CONFIG.colors.accent};">
                            <div style="color: ${CONFIG.colors.secondary}; font-size: 24px; margin-bottom: 8px;">⚡</div>
                            <div style="color: ${CONFIG.colors.text}; font-size: 14px; font-weight: 600;">50% Time Saved</div>
                            <div style="color: #666; font-size: 13px;">on admin tasks</div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Footer -->
            <div style="background-color: ${CONFIG.colors.background}; padding: 30px 40px; text-align: center; border-top: 1px solid #eee;">
                <div style="margin-bottom: 15px;">
                    <strong style="color: ${CONFIG.colors.primary}; font-size: 16px;">Kawacu Kennedy</strong>
                </div>
                <div style="color: ${CONFIG.colors.text}; font-size: 14px; margin-bottom: 10px;">
                    CEO | OptiServe AI
                </div>
                <div style="color: #666; font-size: 12px; line-height: 1.4;">
                    Helping med spas attract more clients and increase revenue<br>
                    through intelligent automation and AI-powered engagement
                </div>
                <div style="margin-top: 20px; padding-top: 20px; border-top: 1px solid #ddd;">
                    <a href="${CONFIG.calLink}" style="color: ${CONFIG.colors.secondary}; text-decoration: none; font-size: 12px;">
                        📅 Schedule Your Demo: ${CONFIG.calLink}
                    </a>
                </div>
            </div>
        </div>
    </body>
    </html>
  `;

  // Plain text version
  const textBody = `${message}

---

Ready to Accelerate ${prospect.clinicName}'s Growth?
Book a personalized demo: ${CONFIG.calLink}

Kawacu Kennedy, CEO
OptiServe AI
Helping med spas grow through AI automation`;

  try {
    console.log('📤 Sending via Resend API...');
    const response = await resend.emails.send({
      from: `${CONFIG.fromName} <${CONFIG.fromEmail}>`,
      to: [prospect.email],
      subject: subject,
      text: textBody,
      html: htmlBody,
    });

    console.log('🔍 Resend response:', JSON.stringify(response, null, 2));

    // Handle Resend API response structure
    if (response.error) {
      // Resend returned an error
      const errorMsg = response.error.error || response.error.message || 'Unknown error';
      console.log(`❌ Resend API error (${response.error.statusCode}):`, errorMsg);
      throw new Error(errorMsg);
    }

    if (response.data && response.data.id) {
      // Success case with new Resend API structure
      console.log(`✅ Email sent successfully to ${prospect.firstName} at ${prospect.clinicName}`);
      console.log(`📨 Message ID: ${response.data.id}`);
      
      // Log the successful send
      await logMedSpaActivity(prospect, 'sent', subject);
      return { success: true, messageId: response.data.id };
    } else if (response.id) {
      // Success case with old Resend API structure
      console.log(`✅ Email sent successfully to ${prospect.firstName} at ${prospect.clinicName}`);
      console.log(`📨 Message ID: ${response.id}`);
      
      // Log the successful send
      await logMedSpaActivity(prospect, 'sent', subject);
      return { success: true, messageId: response.id };
    } else {
      console.log('❌ Invalid Resend response structure:', response);
      throw new Error(`No message ID returned from Resend. Response: ${JSON.stringify(response)}`);
    }
  } catch (error) {
    console.error(`❌ Failed to send email to ${prospect.firstName}:`, error.message);
    await logMedSpaActivity(prospect, 'failed', subject, error.message);
    throw error;
  }
}

/**
 * Log med-spa email activity
 */
async function logMedSpaActivity(prospect, status, subject, error = null) {
  const logWriter = createCsvWriter({
    path: PATHS.logs,
    header: [
      { id: 'timestamp', title: 'Timestamp' },
      { id: 'email', title: 'Email' },
      { id: 'firstName', title: 'First Name' },
      { id: 'clinicName', title: 'Clinic Name' },
      { id: 'status', title: 'Status' },
      { id: 'subject', title: 'Subject' },
      { id: 'error', title: 'Error' }
    ],
    append: true
  });

  const record = {
    timestamp: new Date().toISOString(),
    email: prospect.email,
    firstName: prospect.firstName,
    clinicName: prospect.clinicName,
    status,
    subject: subject || '',
    error: error || ''
  };

  await logWriter.writeRecords([record]);

  // If sent successfully, add to sent prospects
  if (status === 'sent') {
    const sentWriter = createCsvWriter({
      path: PATHS.sent,
      header: [
        { id: 'email', title: 'Email' },
        { id: 'firstName', title: 'First Name' },
        { id: 'clinicName', title: 'Clinic Name' },
        { id: 'sentAt', title: 'Sent At' },
        { id: 'followUpDue', title: 'Follow Up Due' }
      ],
      append: true
    });

    const followUpDate = new Date();
    followUpDate.setDate(followUpDate.getDate() + CONFIG.followUpDelayDays);

    await sentWriter.writeRecords([{
      email: prospect.email,
      firstName: prospect.firstName,
      clinicName: prospect.clinicName,
      sentAt: new Date().toISOString(),
      followUpDue: followUpDate.toISOString()
    }]);
  }
}

/**
 * Daily job to send med-spa emails
 */
async function dailyMedSpaJob() {
  console.log('\n🏥 Starting daily med-spa email job...');
  console.log(`📅 Date: ${new Date().toLocaleString()}`);
  
  try {
    await initializeDataDirectory();
    
    const unsentProspects = await getUnsentMedSpaProspects();
    const prospectsToSend = unsentProspects.slice(0, CONFIG.dailyEmailCount);
    
    console.log(`📊 Sending to ${prospectsToSend.length} med-spa prospects today`);
    
    if (prospectsToSend.length === 0) {
      console.log('✅ No new med-spa prospects to email today');
      return;
    }
    
    let emailsSent = 0;
    let emailsFailed = 0;
    
    for (let i = 0; i < prospectsToSend.length; i++) {
      const prospect = prospectsToSend[i];
      console.log(`\n🏥 [${i + 1}/${prospectsToSend.length}] Processing: ${prospect.firstName} at ${prospect.clinicName}`);
      
      try {
        await sendMedSpaEmail(prospect);
        emailsSent++;
        console.log(`✅ Email sent to ${prospect.firstName} at ${prospect.clinicName}`);
        
        // Delay between emails
        if (i < prospectsToSend.length - 1) {
          console.log('⏳ Waiting 10 seconds before next email...');
          await new Promise(resolve => setTimeout(resolve, 10000));
        }
      } catch (error) {
        emailsFailed++;
        console.error(`❌ Failed to send to ${prospect.firstName}:`, error.message);
        continue;
      }
    }
    
    console.log('\n✅ Med-spa email job completed');
    console.log(`📈 Sent: ${emailsSent} | Failed: ${emailsFailed}`);
    console.log(`📊 Success rate: ${((emailsSent / (emailsSent + emailsFailed)) * 100).toFixed(1)}%`);
    
  } catch (error) {
    console.error('❌ Med-spa daily job failed:', error.message);
  }
}

/**
 * Test single med-spa email
 */
async function testMedSpaEmail() {
  console.log('🧪 Testing med-spa email system...\n');
  
  await initializeDataDirectory();
  
  const prospects = await loadMedSpaProspects();
  if (prospects.length === 0) {
    console.log('❌ No prospects found. Please add prospects to data/medspa-prospects.csv');
    return;
  }
  
  const testProspect = prospects[0];
  console.log(`📧 Sending test email to: ${testProspect.firstName} at ${testProspect.clinicName}`);
  
  try {
    const result = await sendMedSpaEmail(testProspect);
    console.log('✅ Test email sent successfully!');
    console.log(`📨 Message ID: ${result.messageId}`);
    console.log('\n📬 Check your email for the beautifully designed med-spa email!');
  } catch (error) {
    console.error('❌ Test email failed:', error.message);
    if (error.message.includes('testing emails to your own email address')) {
      console.log('\n💡 TIP: For testing mode, use testMedSpaEmailToSender() instead');
    }
  }
}

/**
 * Test med-spa email to verified sender (for testing mode)
 */
async function testMedSpaEmailToSender() {
  console.log('🧪 Testing med-spa email system (sender mode)...\n');
  
  await initializeDataDirectory();
  
  // Create a test prospect using the sender's email for testing
  const testProspect = {
    firstName: 'Kennedy',
    clinicName: 'Test Med Spa',
    email: 'kawacukent@gmail.com', // Use verified sender email
    city: 'Austin',
    state: 'TX',
    services: 'Botox, Fillers, Facials'
  };
  
  console.log(`📧 Sending test email to: ${testProspect.firstName} at ${testProspect.clinicName}`);
  console.log('⚠️  Using verified sender email for testing mode');
  
  try {
    const result = await sendMedSpaEmail(testProspect);
    console.log('✅ Test email sent successfully!');
    console.log(`📨 Message ID: ${result.messageId}`);
    console.log('\n📬 Check your email for the beautifully designed med-spa email!');
    console.log('🔍 This is how the email will look for your actual prospects');
  } catch (error) {
    console.error('❌ Test email failed:', error.message);
  }
}

// Initialize and export
if (!initializeResend()) {
  console.error('❌ Failed to initialize Resend. Check your API key.');
  process.exit(1);
}

// Schedule daily job
console.log('⏰ Scheduling daily med-spa email job for 10:00 AM...');
cron.schedule('0 10 * * *', dailyMedSpaJob, {
  timezone: "America/New_York"
});

console.log('\n🏥 MED-SPA EMAIL AUTOMATION AGENT READY!');
console.log('================================================');
console.log('✅ Beautiful email template loaded');
console.log('✅ AI personalization active');
console.log('✅ Med-spa specific messaging');
console.log('✅ Professional OptiServe AI branding');
console.log('\n📋 Commands:');
console.log('• Run manually: node index-medspa.js');
console.log('• Test single email: node -e "require(\'./index-medspa\').testMedSpaEmail()"');
console.log('\n🎯 Ready to help med spas grow with AI! 🚀');

module.exports = {
  loadMedSpaProspects,
  sendMedSpaEmail,
  dailyMedSpaJob,
  testMedSpaEmail,
  testMedSpaEmailToSender,
  generateMedSpaMessage
};

// If run directly, execute daily job
if (require.main === module) {
  dailyMedSpaJob();
}
