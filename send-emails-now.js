const { Resend } = require('resend');
const csv = require('csv-parser');
const fs = require('fs-extra');
const path = require('path');
const createCsvWriter = require('csv-writer').createObjectCsvWriter;
require('dotenv').config();

// Initialize Resend
const resend = new Resend(process.env.RESEND_API_KEY);

// Configuration
const CONFIG = {
  calLink: process.env.CAL_LINK || 'https://cal.com/kawacu-kent-vnfqcr/15min',
  fromEmail: process.env.FROM_EMAIL || 'onboarding@resend.dev',
  fromName: process.env.FROM_NAME || 'Kawacu Kennedy',
  emailDelay: 30000, // 30 seconds between emails
};

// Load prospects
async function loadProspects() {
  const prospectsPath = path.join(__dirname, 'data', 'prospects.csv');
  const prospects = [];
  
  if (!await fs.pathExists(prospectsPath)) {
    throw new Error('Prospects file not found');
  }
  
  return new Promise((resolve, reject) => {
    fs.createReadStream(prospectsPath)
      .pipe(csv())
      .on('data', (data) => {
        if (data.name && data.email && data.company) {
          prospects.push({
            name: data.name.trim(),
            email: data.email.trim().toLowerCase(),
            company: data.company.trim(),
            industry: data.industry?.trim() || 'Business',
            role: data.role?.trim() || 'Decision Maker'
          });
        }
      })
      .on('end', () => {
        console.log(`📋 Loaded ${prospects.length} prospects`);
        resolve(prospects);
      })
      .on('error', reject);
  });
}

// Generate professional email message
function generateProfessionalMessage(prospect) {
  const messages = {
    'SaaS': `Hi ${prospect.name},

I've been researching companies like ${prospect.company} and noticed the potential for significant efficiency gains through AI-powered automation.

Many SaaS companies are experiencing 40-60% improvements in customer onboarding speed and 30% reduction in support costs by implementing intelligent automation workflows.

At OptiServe AI, we specialize in helping growing SaaS companies streamline operations, automate customer engagement, and scale efficiently without proportional increases in overhead.

I'd love to show you how ${prospect.company} could benefit from similar automation solutions.`,

    'E-commerce': `Hi ${prospect.name},

I've been looking into how e-commerce businesses like ${prospect.company} can leverage AI automation to scale more efficiently and improve customer experience.

E-commerce companies using our automation solutions typically see 25-35% improvements in order processing speed and 50% reduction in customer service response times.

At OptiServe AI, we help e-commerce businesses automate inventory management, customer communications, and fulfillment processes to drive growth while reducing operational complexity.

I'd be happy to discuss how we could help ${prospect.company} achieve similar results.`,

    'Healthcare Technology': `Hi ${prospect.name},

I've been researching healthcare technology companies like ${prospect.company} and see tremendous opportunities for AI-powered process optimization.

Healthcare tech companies working with us typically achieve 35-45% improvements in data processing efficiency and significantly enhanced patient engagement through intelligent automation.

At OptiServe AI, we specialize in helping healthcare technology companies streamline operations, automate compliance reporting, and improve patient communication workflows.

I'd love to explore how we could help ${prospect.company} optimize your operations.`,

    'Default': `Hi ${prospect.name},

I've been researching companies like ${prospect.company} and noticed significant opportunities for efficiency improvements through business automation.

Companies in your industry typically achieve 30-50% time savings and substantial cost reductions by implementing AI-powered automation solutions.

At OptiServe AI, we help growing businesses streamline operations, automate repetitive tasks, and optimize workflows to focus on high-value activities.

I'd love to discuss how we could help ${prospect.company} achieve similar improvements.`
  };

  const baseMessage = messages[prospect.industry] || messages['Default'];
  
  return `${baseMessage}

Ready to discuss how OptiServe AI can help ${prospect.company}?
Book a 15-minute call: ${CONFIG.calLink}

Best regards,
Kawacu Kennedy, CEO
OptiServe AI`;
}

// Send email to prospect
async function sendEmailToProspect(prospect) {
  console.log(`📧 Sending email to ${prospect.name} at ${prospect.company}...`);
  
  const message = generateProfessionalMessage(prospect);
  const subject = `Business automation opportunities for ${prospect.company}`;
  
  const htmlBody = `
    <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; color: #0A2540; line-height: 1.6;">
      <div style="background: linear-gradient(135deg, #0A2540 0%, #005F73 100%); padding: 25px; text-align: center;">
        <h2 style="color: white; margin: 0; font-weight: 300; font-size: 24px;">OptiServe AI</h2>
        <p style="color: rgba(255,255,255,0.8); margin: 8px 0 0 0; font-size: 14px;">Business Automation & AI Solutions</p>
      </div>
      <div style="padding: 35px; background: #f8f9fa;">
        <div style="white-space: pre-line; margin-bottom: 30px; font-size: 16px; color: #333;">${message.replace(/\n/g, '<br>')}</div>
        <div style="text-align: center; padding: 25px; background: white; border-radius: 10px; border-left: 5px solid #94A3B8; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
          <p style="margin: 0 0 18px 0; color: #005F73; font-weight: 500; font-size: 16px;">Ready to discuss how OptiServe AI can help ${prospect.company}?</p>
          <a href="${CONFIG.calLink}" style="display: inline-block; background: #005F73; color: white; padding: 16px 32px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">📅 Book a 15-Minute Call</a>
        </div>
      </div>
      <div style="text-align: center; padding: 25px; color: #94A3B8; font-size: 13px; border-top: 1px solid #eee;">
        <p style="margin: 0 0 5px 0;"><strong>Kawacu Kennedy</strong></p>
        <p style="margin: 0; color: #666;">CEO | OptiServe AI</p>
      </div>
    </div>
  `;

  try {
    const response = await resend.emails.send({
      from: `Kawacu Kennedy <onboarding@resend.dev>`,
      to: [prospect.email],
      subject: subject,
      text: message,
      html: htmlBody,
    });

    if (response.error) {
      throw new Error(response.error.message || response.error.error);
    }

    const messageId = response.data?.id || response.id;
    console.log(`✅ Email sent successfully to ${prospect.name}`);
    console.log(`📨 Message ID: ${messageId}`);
    
    // Log the successful send
    await logEmailActivity(prospect, 'sent', subject, messageId);
    
    return { success: true, messageId };
  } catch (error) {
    console.error(`❌ Failed to send email to ${prospect.name}:`, error.message);
    await logEmailActivity(prospect, 'failed', subject, null, error.message);
    throw error;
  }
}

// Log email activity
async function logEmailActivity(prospect, status, subject, messageId, error = null) {
  const logPath = path.join(__dirname, 'data', 'email_logs.csv');
  
  const writer = createCsvWriter({
    path: logPath,
    header: [
      { id: 'timestamp', title: 'TIMESTAMP' },
      { id: 'email', title: 'EMAIL' },
      { id: 'name', title: 'NAME' },
      { id: 'company', title: 'COMPANY' },
      { id: 'status', title: 'STATUS' },
      { id: 'subject', title: 'SUBJECT' },
      { id: 'messageId', title: 'MESSAGE_ID' },
      { id: 'error', title: 'ERROR' }
    ],
    append: true
  });

  await writer.writeRecords([{
    timestamp: new Date().toISOString(),
    email: prospect.email,
    name: prospect.name,
    company: prospect.company,
    status,
    subject,
    messageId: messageId || '',
    error: error || ''
  }]);
}

// Main function to send emails
async function sendEmails() {
  console.log('🚀 STARTING REAL-TIME EMAIL CAMPAIGN');
  console.log('=====================================');
  
  try {
    const prospects = await loadProspects();
    
    if (prospects.length === 0) {
      console.log('❌ No prospects found to email');
      return;
    }

    console.log(`📊 Found ${prospects.length} prospects to email`);
    console.log(`⏱️  Estimated completion time: ${Math.ceil(prospects.length * CONFIG.emailDelay / 1000 / 60)} minutes\n`);

    let emailsSent = 0;
    let emailsFailed = 0;

    for (let i = 0; i < prospects.length; i++) {
      const prospect = prospects[i];
      console.log(`\n[${i + 1}/${prospects.length}] Processing: ${prospect.name} at ${prospect.company}`);
      
      try {
        await sendEmailToProspect(prospect);
        emailsSent++;
        
        // Wait before sending next email (except for the last one)
        if (i < prospects.length - 1) {
          console.log(`⏳ Waiting ${CONFIG.emailDelay / 1000} seconds before next email...`);
          await new Promise(resolve => setTimeout(resolve, CONFIG.emailDelay));
        }
      } catch (error) {
        emailsFailed++;
        console.error(`❌ Failed to send to ${prospect.name}: ${error.message}`);
        continue;
      }
    }

    console.log('\n🎉 EMAIL CAMPAIGN COMPLETE!');
    console.log('===========================');
    console.log(`✅ Emails Sent: ${emailsSent}`);
    console.log(`❌ Failed: ${emailsFailed}`);
    console.log(`📈 Success Rate: ${((emailsSent / prospects.length) * 100).toFixed(1)}%`);
    console.log(`\n🎯 All emails include your Cal.com link: ${CONFIG.calLink}`);
    console.log('📬 Prospects can now book 15-minute meetings with you!');

  } catch (error) {
    console.error('❌ Email campaign failed:', error.message);
  }
}

// Run if called directly
if (require.main === module) {
  sendEmails().catch(console.error);
}

module.exports = { sendEmails };
