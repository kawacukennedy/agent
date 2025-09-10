const { Resend } = require('resend');
require('dotenv').config();

// Initialize Resend
const resend = new Resend(process.env.RESEND_API_KEY);

async function sendDemoEmail() {
  console.log('🎯 SENDING DEMO EMAIL TO YOUR VERIFIED ADDRESS');
  console.log('===============================================');
  console.log('This shows exactly what your prospects will receive!\n');

  // Use first prospect as example
  const demoProspect = {
    name: 'Sarah Chen',
    company: 'TechGrowth Solutions',
    email: 'kawacukent@gmail.com', // Your verified address
    industry: 'SaaS',
    role: 'CEO'
  };

  const message = `Hi ${demoProspect.name},

I've been researching companies like ${demoProspect.company} and noticed the potential for significant efficiency gains through AI-powered automation.

Many SaaS companies are experiencing 40-60% improvements in customer onboarding speed and 30% reduction in support costs by implementing intelligent automation workflows.

At OptiServe AI, we specialize in helping growing SaaS companies streamline operations, automate customer engagement, and scale efficiently without proportional increases in overhead.

I'd love to show you how ${demoProspect.company} could benefit from similar automation solutions.

Ready to discuss how OptiServe AI can help ${demoProspect.company}?
Book a 15-minute call: https://cal.com/kawacu-kent-vnfqcr/15min

Best regards,
Kawacu Kennedy, CEO
OptiServe AI`;

  const htmlBody = `
    <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; color: #0A2540; line-height: 1.6;">
      <div style="background: linear-gradient(135deg, #0A2540 0%, #005F73 100%); padding: 25px; text-align: center;">
        <h2 style="color: white; margin: 0; font-weight: 300; font-size: 24px;">OptiServe AI</h2>
        <p style="color: rgba(255,255,255,0.8); margin: 8px 0 0 0; font-size: 14px;">Business Automation & AI Solutions</p>
      </div>
      <div style="padding: 35px; background: #f8f9fa;">
        <div style="white-space: pre-line; margin-bottom: 30px; font-size: 16px; color: #333;">${message.replace(/\n/g, '<br>')}</div>
        <div style="text-align: center; padding: 25px; background: white; border-radius: 10px; border-left: 5px solid #94A3B8; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
          <p style="margin: 0 0 18px 0; color: #005F73; font-weight: 500; font-size: 16px;">Ready to discuss how OptiServe AI can help ${demoProspect.company}?</p>
          <a href="https://cal.com/kawacu-kent-vnfqcr/15min" style="display: inline-block; background: #005F73; color: white; padding: 16px 32px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">📅 Book a 15-Minute Call</a>
        </div>
      </div>
      <div style="text-align: center; padding: 25px; color: #94A3B8; font-size: 13px; border-top: 1px solid #eee;">
        <p style="margin: 0 0 5px 0;"><strong>Kawacu Kennedy</strong></p>
        <p style="margin: 0; color: #666;">CEO | OptiServe AI</p>
        <p style="margin: 10px 0 0 0; font-size: 11px; color: #999;">📧 DEMO: This is what Sarah Chen at TechGrowth Solutions would receive</p>
      </div>
    </div>
  `;

  try {
    console.log('📧 Sending demo email to your verified address...');
    
    const response = await resend.emails.send({
      from: `Kawacu Kennedy <onboarding@resend.dev>`,
      to: ['kawacukent@gmail.com'],
      subject: 'DEMO: Business automation opportunities for TechGrowth Solutions',
      text: message,
      html: htmlBody,
    });

    if (response.error) {
      throw new Error(response.error.message || response.error.error);
    }

    const messageId = response.data?.id || response.id;
    console.log('✅ Demo email sent successfully!');
    console.log(`📨 Message ID: ${messageId}`);
    console.log('\n🎯 DEMO RESULTS:');
    console.log('================');
    console.log('✅ Professional HTML email template working');
    console.log('✅ Your "Kawacu Kennedy, CEO" signature included');
    console.log('✅ 15-minute Cal.com booking link integrated');
    console.log('✅ Industry-specific personalization (SaaS example)');
    console.log('✅ OptiServe AI branding and professional design');
    
    console.log('\n📬 CHECK YOUR EMAIL NOW!');
    console.log('This is exactly what your 8 qualified prospects would receive.');
    
    console.log('\n🚀 TO SEND TO REAL PROSPECTS:');
    console.log('1. Verify your domain optiserveai.com at resend.com/domains');
    console.log('2. Update FROM_EMAIL in .env to kennedy@optiserveai.com');
    console.log('3. Run the automation again - emails will go to real prospects!');
    
    return { success: true, messageId };
  } catch (error) {
    console.error('❌ Demo email failed:', error.message);
    throw error;
  }
}

// Run demo
sendDemoEmail().catch(console.error);
