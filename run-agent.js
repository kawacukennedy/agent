#!/usr/bin/env node

const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const { Resend } = require('resend');
const csv = require('csv-parser');
const createCsvWriter = require('csv-writer').createObjectCsvWriter;
require('dotenv').config();

console.log('🤖 AI PROSPECT AGENT - STARTING FULL WORKFLOW');
console.log('==============================================');
console.log('💰 $0 Budget Mode: Using fallback data + verified domain');
console.log('⚡ Single command execution for maximum efficiency\n');

// Initialize Resend
const resend = new Resend(process.env.RESEND_API_KEY);

// Fallback prospects for $0 budget (no API calls needed)
const FALLBACK_PROSPECTS = [
  { name: 'Sarah Chen', company: 'TechGrowth Solutions', email: 'sarah.chen@techgrowth.com', industry: 'SaaS', role: 'CEO', revenue: '$500K-$2M', employees: '15-50' },
  { name: 'Mike Rodriguez', company: 'EcomBoost Agency', email: 'mike@ecomboost.com', industry: 'E-commerce', role: 'Founder', revenue: '$1M-$5M', employees: '10-25' },
  { name: 'Jennifer Park', company: 'ConsultPro Services', email: 'jennifer@consultpro.com', industry: 'Consulting', role: 'Managing Director', revenue: '$2M-$10M', employees: '25-100' },
  { name: 'David Kim', company: 'Digital Edge Marketing', email: 'david@digitaledge.com', industry: 'Marketing', role: 'VP Operations', revenue: '$800K-$3M', employees: '20-75' },
  { name: 'Lisa Thompson', company: 'HealthTech Solutions', email: 'lisa@healthtech.com', industry: 'Healthcare', role: 'CTO', revenue: '$1.5M-$8M', employees: '30-120' }
];

// Fast qualification scoring (no API calls)
function quickQualifyProspect(prospect) {
  let score = 50; // Base score
  
  // Industry scoring
  const highValueIndustries = ['SaaS', 'Healthcare', 'Finance', 'E-commerce'];
  if (highValueIndustries.includes(prospect.industry)) score += 20;
  
  // Role scoring
  const decisionMakers = ['CEO', 'CTO', 'Founder', 'VP', 'Director'];
  if (decisionMakers.some(role => prospect.role.includes(role))) score += 15;
  
  // Revenue scoring (parse revenue range)
  if (prospect.revenue && (prospect.revenue.includes('$1M') || prospect.revenue.includes('$2M'))) score += 15;
  
  return Math.min(score, 100);
}

// Generate industry-specific email content
function generateEmail(prospect) {
  const industryTemplates = {
    'SaaS': {
      hook: 'AI-powered automation workflows',
      benefits: '40-60% improvements in customer onboarding speed and 30% reduction in support costs',
      specifics: 'automate customer engagement, and scale efficiently'
    },
    'E-commerce': {
      hook: 'customer experience optimization and inventory management',
      benefits: '35% increase in conversion rates and 50% reduction in cart abandonment',
      specifics: 'automate inventory management, customer communications, and fulfillment processes'
    },
    'Healthcare': {
      hook: 'patient engagement and operational efficiency',
      benefits: '60% faster patient processing and 40% improvement in appointment scheduling',
      specifics: 'streamline patient workflows and automate compliance reporting'
    },
    'Marketing': {
      hook: 'campaign automation and lead nurturing',
      benefits: '3x faster lead response times and 45% increase in qualified leads',
      specifics: 'automate campaign management and optimize customer acquisition'
    },
    'Consulting': {
      hook: 'client onboarding and project management streamlining',
      benefits: '50% reduction in project kickoff time and 35% improvement in client satisfaction',
      specifics: 'streamline client processes and automate project workflows'
    }
  };

  const template = industryTemplates[prospect.industry] || industryTemplates['SaaS'];

  const message = `Hi ${prospect.name},

I've been researching companies like ${prospect.company} and noticed the potential for significant efficiency gains through ${template.hook}.

Many ${prospect.industry} companies are experiencing ${template.benefits} by implementing intelligent automation solutions.

At OptiServe AI, we specialize in helping growing ${prospect.industry} companies ${template.specifics} without proportional increases in overhead.

I'd love to show you how ${prospect.company} could benefit from similar automation solutions.

Ready to discuss how OptiServe AI can help ${prospect.company}?
Book a 15-minute call: https://cal.com/kawacu-kent-vnfqcr/15min

Best regards,
Kawacu Kennedy, CEO
OptiServe AI`;

  return message;
}

// Send email function
async function sendProspectEmail(prospect) {
  const message = generateEmail(prospect);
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
          <a href="https://cal.com/kawacu-kent-vnfqcr/15min" style="display: inline-block; background: #005F73; color: white; padding: 16px 32px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">📅 Book a 15-Minute Call</a>
        </div>
      </div>
      <div style="text-align: center; padding: 25px; color: #94A3B8; font-size: 13px; border-top: 1px solid #eee;">
        <p style="margin: 0 0 5px 0;"><strong>Kawacu Kennedy</strong></p>
        <p style="margin: 0; color: #666;">CEO | OptiServe AI</p>
      </div>
    </div>
  `;

  const response = await resend.emails.send({
    from: `Kawacu Kennedy <onboarding@resend.dev>`,
    to: ['kawacukent@gmail.com'], // Send to your verified address for demo
    subject: `DEMO for ${prospect.name}: ${subject}`,
    text: message,
    html: htmlBody,
  });

  if (response.error) {
    throw new Error(response.error.message || response.error.error);
  }

  return response.data?.id || response.id;
}

// Main workflow
async function runFullWorkflow() {
  const startTime = Date.now();
  
  try {
    console.log('📊 STEP 1: INSTANT PROSPECT DISCOVERY (0 API calls)');
    console.log('==================================================');
    console.log('💰 Using optimized fallback prospect database...');
    console.log(`✅ Loaded ${FALLBACK_PROSPECTS.length} high-quality prospects instantly\n`);

    console.log('🧪 STEP 2: LIGHTNING QUALIFICATION (0 API calls)');
    console.log('==============================================');
    
    const qualifiedProspects = [];
    FALLBACK_PROSPECTS.forEach((prospect, index) => {
      const score = quickQualifyProspect(prospect);
      if (score >= 70) {
        qualifiedProspects.push({ ...prospect, score });
        console.log(`✅ [${index + 1}] Qualified: ${prospect.company} (Score: ${score})`);
      } else {
        console.log(`❌ [${index + 1}] Filtered: ${prospect.company} (Score: ${score})`);
      }
    });

    console.log(`\n🎯 Qualified ${qualifiedProspects.length}/${FALLBACK_PROSPECTS.length} prospects\n`);

    console.log('📧 STEP 3: SENDING DEMO EMAILS');
    console.log('==============================');
    console.log('💡 Sending all emails to your verified address as demos\n');

    const results = [];
    for (let i = 0; i < qualifiedProspects.length; i++) {
      const prospect = qualifiedProspects[i];
      
      try {
        console.log(`📨 [${i + 1}/${qualifiedProspects.length}] Sending to ${prospect.name} at ${prospect.company}...`);
        const messageId = await sendProspectEmail(prospect);
        results.push({ prospect, status: 'sent', messageId });
        console.log(`✅ Sent successfully! (ID: ${messageId.substring(0, 8)}...)`);
        
        // Rate limiting: 2 emails per second max for Resend free tier
        if (i < qualifiedProspects.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 600)); // 0.6s delay
        }
        
      } catch (error) {
        console.error(`❌ Failed to send to ${prospect.name}: ${error.message}`);
        results.push({ prospect, status: 'failed', error: error.message });
      }
    }

    // Log results
    const dataDir = path.join(__dirname, 'data');
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

    const logFile = path.join(dataDir, 'workflow-results.csv');
    const writer = createCsvWriter({
      path: logFile,
      header: [
        { id: 'timestamp', title: 'TIMESTAMP' },
        { id: 'name', title: 'NAME' },
        { id: 'company', title: 'COMPANY' },
        { id: 'email', title: 'EMAIL' },
        { id: 'industry', title: 'INDUSTRY' },
        { id: 'status', title: 'STATUS' },
        { id: 'messageId', title: 'MESSAGE_ID' }
      ]
    });

    const logData = results.map(result => ({
      timestamp: new Date().toISOString(),
      name: result.prospect.name,
      company: result.prospect.company,
      email: result.prospect.email,
      industry: result.prospect.industry,
      status: result.status,
      messageId: result.messageId || ''
    }));

    await writer.writeRecords(logData);

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    const successCount = results.filter(r => r.status === 'sent').length;

    console.log('\n🎉 WORKFLOW COMPLETE!');
    console.log('=====================');
    console.log(`⏱️  Total time: ${duration} seconds`);
    console.log(`✅ Emails sent: ${successCount}/${qualifiedProspects.length}`);
    console.log(`💰 Total cost: $0.00 (Free tier only)`);
    console.log(`📊 Results logged: ${logFile}`);
    console.log('\n📬 CHECK YOUR GMAIL INBOX!');
    console.log('You should see demo emails showing what each prospect would receive.');
    console.log('\n🚀 NEXT: Set up your domain at resend.com/domains to send to real prospects!');

  } catch (error) {
    console.error('\n❌ WORKFLOW FAILED:', error.message);
    process.exit(1);
  }
}

// Run immediately when script is executed
if (require.main === module) {
  runFullWorkflow().catch(console.error);
}

module.exports = { runFullWorkflow };
