const { quickDiscovery, runProspectDiscovery } = require('./prospect-discovery');
const fs = require('fs-extra');
const path = require('path');
const cron = require('node-cron');
require('dotenv').config();

// Configuration
const AUTOMATION_CONFIG = {
  dailyDiscoveryLimit: 20,
  dailyEmailLimit: 10,
  targetIndustries: ['business automation', 'saas', 'ecommerce', 'consulting', 'healthcare'],
  discoverySchedule: '0 8 * * *', // 8 AM daily
};

/**
 * Replace existing prospects with newly discovered ones
 */
async function replaceProspects(newProspectsFile, targetFile) {
  const newProspectsPath = path.join(__dirname, 'data', newProspectsFile);
  const targetPath = path.join(__dirname, 'data', targetFile);
  
  if (await fs.pathExists(newProspectsPath)) {
    const backupPath = targetPath + '.backup.' + Date.now();
    if (await fs.pathExists(targetPath)) {
      await fs.copy(targetPath, backupPath);
      console.log(`📦 Backed up existing prospects to ${path.basename(backupPath)}`);
    }
    
    await fs.copy(newProspectsPath, targetPath);
    console.log(`✅ Replaced prospects in ${targetFile}`);
    await fs.remove(newProspectsPath);
    return true;
  }
  return false;
}

/**
 * Discover and qualify prospects, then start email automation
 */
async function runFullAutomation(options = {}) {
  const {
    industry = 'business automation',
    prospectCount = 15,
    startEmailsImmediately = true,
    targetType = 'general'
  } = options;
  
  console.log('🚀 FULL AUTOMATION WORKFLOW STARTING');
  console.log('====================================');
  console.log(`Industry: ${industry}`);
  console.log(`Prospect Count: ${prospectCount}`);
  console.log(`Start Emails: ${startEmailsImmediately}\n`);
  
  try {
    // Step 1: Discover and qualify prospects
    console.log('🔍 PHASE 1: PROSPECT DISCOVERY & QUALIFICATION');
    const results = await quickDiscovery(industry, prospectCount);
    
    if (!results || !results.qualified || results.qualified.length === 0) {
      console.log('❌ No qualified prospects found.');
      return;
    }
    
    console.log(`✅ Found ${results.qualified.length} qualified prospects`);
    
    // Step 2: Integrate with email system
    console.log('\n📧 PHASE 2: EMAIL SYSTEM INTEGRATION');
    
    let emailSystemFile, emailSystemScript;
    if (targetType === 'medspa' || industry === 'medspa') {
      emailSystemFile = 'medspa-prospects.csv';
      emailSystemScript = 'index-medspa.js';
      console.log('🏥 Using Med-Spa email automation');
    } else {
      emailSystemFile = 'prospects.csv';
      emailSystemScript = 'index-production.js';
      console.log('🏢 Using general business email automation');
    }
    
    const newProspectsFile = targetType === 'medspa' ? 'medspa-prospects-new.csv' : 'prospects-new.csv';
    const replaced = await replaceProspects(newProspectsFile, emailSystemFile);
    
    if (!replaced) {
      console.log('❌ Failed to replace prospects');
      return;
    }
    
    // Step 3: Start email automation
    if (startEmailsImmediately) {
      console.log('\n📨 PHASE 3: STARTING EMAIL AUTOMATION');
      const { spawn } = require('child_process');
      
      console.log(`🚀 Launching ${emailSystemScript}...`);
      const emailProcess = spawn('node', [emailSystemScript], {
        cwd: __dirname,
        stdio: 'inherit'
      });
      
      await new Promise(resolve => setTimeout(resolve, 3000));
      console.log('✅ Email automation started!');
    }
    
    console.log('\n🎉 FULL AUTOMATION COMPLETE!');
    console.log(`✅ Discovered: ${results.discovered.length} prospects`);
    console.log(`✅ Qualified: ${results.qualified.length} prospects`);
    
    return {
      discovered: results.discovered.length,
      qualified: results.qualified.length,
      emailSystem: emailSystemFile
    };
    
  } catch (error) {
    console.error('❌ Full automation failed:', error.message);
    throw error;
  }
}

/**
 * Daily automated workflow
 */
async function dailyAutomation() {
  console.log('📅 RUNNING DAILY AUTOMATION');
  
  try {
    const industries = AUTOMATION_CONFIG.targetIndustries;
    const today = new Date().getDay();
    const industry = industries[today % industries.length];
    
    console.log(`🎯 Today's focus: ${industry}`);
    
    await runFullAutomation({
      industry: industry,
      prospectCount: AUTOMATION_CONFIG.dailyDiscoveryLimit,
      startEmailsImmediately: true,
      targetType: industry === 'medspa' ? 'medspa' : 'general'
    });
    
  } catch (error) {
    console.error('❌ Daily automation failed:', error.message);
  }
}

/**
 * Start continuous automation with scheduling
 */
function startScheduledAutomation() {
  console.log('⏰ STARTING SCHEDULED AUTOMATION');
  console.log('Industries:', AUTOMATION_CONFIG.targetIndustries.join(', '));
  
  cron.schedule(AUTOMATION_CONFIG.discoverySchedule, async () => {
    console.log('\n⏰ Scheduled automation triggered');
    await dailyAutomation();
  }, {
    timezone: process.env.TZ || "America/New_York"
  });
  
  console.log('\n✅ Automation scheduled!');
  console.log('🔄 Running continuously... Press Ctrl+C to stop');
}

module.exports = {
  runFullAutomation,
  dailyAutomation,
  startScheduledAutomation,
  AUTOMATION_CONFIG
};

// If run directly
if (require.main === module) {
  const args = process.argv.slice(2);
  const command = args[0] || 'run';
  
  switch (command) {
    case 'schedule':
      startScheduledAutomation();
      break;
    case 'daily':
      dailyAutomation().catch(console.error);
      break;
    case 'run':
    default:
      const industry = args[1] || 'business automation';
      const count = parseInt(args[2]) || 15;
      runFullAutomation({ industry, prospectCount: count }).catch(console.error);
      break;
  }
}
