#!/usr/bin/env node

const { 
  getProductionStatus,
  performHealthCheck, 
  dailyJob,
  PRODUCTION_CONFIG,
  PATHS
} = require('./index-production');
const fs = require('fs-extra');
const path = require('path');
require('dotenv').config();

// Command line interface for managing the production email agent
const args = process.argv.slice(2);
const command = args[0];

async function showStatus() {
  console.log('🎯 EMAIL AUTOMATION AGENT - PRODUCTION STATUS');
  console.log('='.repeat(55));
  
  try {
    const status = await getProductionStatus();
    
    // System Health
    console.log('\n📊 SYSTEM HEALTH');
    console.log('─'.repeat(20));
    console.log(`Overall Status: ${status.system.status === 'healthy' ? '✅ HEALTHY' : '❌ UNHEALTHY'}`);
    console.log(`Gemini AI: ${status.system.geminiAI === 'healthy' ? '✅' : '❌'} ${status.system.geminiAI}`);
    console.log(`Resend API: ${status.system.resendAPI === 'healthy' ? '✅' : '❌'} ${status.system.resendAPI}`);
    console.log(`Last Check: ${status.system.timestamp ? new Date(status.system.timestamp).toLocaleString() : 'Never'}`);
    
    if (status.system.errors.length > 0) {
      console.log(`Errors: ${status.system.errors.join(', ')}`);
    }
    
    // Email Limits
    console.log('\n📈 EMAIL LIMITS & USAGE');
    console.log('─'.repeat(25));
    console.log(`Today: ${status.limits.dailySent}/${status.limits.dailyLimit} (${status.limits.dailyRemaining} remaining)`);
    console.log(`Month: ${status.limits.monthlySent}/${status.limits.monthlyLimit} (${status.limits.monthlyRemaining} remaining)`);
    
    const dailyPercent = (status.limits.dailySent / status.limits.dailyLimit * 100).toFixed(1);
    const monthlyPercent = (status.limits.monthlySent / status.limits.monthlyLimit * 100).toFixed(1);
    console.log(`Daily Usage: ${dailyPercent}%`);
    console.log(`Monthly Usage: ${monthlyPercent}%`);
    
    // Prospects
    console.log('\n👥 PROSPECTS STATUS');
    console.log('─'.repeat(20));
    console.log(`Total Prospects: ${status.prospects.total}`);
    console.log(`Unsent: ${status.prospects.unsent}`);
    console.log(`Already Sent: ${status.prospects.sent}`);
    console.log(`Progress: ${((status.prospects.sent / status.prospects.total) * 100).toFixed(1)}%`);
    
    // Configuration
    console.log('\n⚙️  CONFIGURATION');
    console.log('─'.repeat(15));
    console.log(`Environment: ${status.config.environment}`);
    console.log(`Email Delay: ${status.config.emailDelay}`);
    console.log(`Follow-up Delay: ${status.config.followUpDelay}`);
    console.log(`Retry Attempts: ${status.config.retryAttempts}`);
    
    // Recent Activity
    await showRecentActivity();
    
  } catch (error) {
    console.error('❌ Error getting status:', error.message);
  }
}

async function showRecentActivity() {
  console.log('\n📋 RECENT ACTIVITY (Last 10 entries)');
  console.log('─'.repeat(35));
  
  try {
    if (await fs.pathExists(PATHS.logs)) {
      const logContent = await fs.readFile(PATHS.logs, 'utf-8');
      const lines = logContent.split('\n').filter(line => line.length > 0);
      const recentLines = lines.slice(-11).slice(1); // Skip header, take last 10
      
      if (recentLines.length === 0) {
        console.log('No recent activity');
        return;
      }
      
      recentLines.reverse().forEach(line => {
        const parts = line.split(',');
        if (parts.length >= 5) {
          const timestamp = new Date(parts[0]).toLocaleString();
          const email = parts[1];
          const name = parts[2];
          const company = parts[3];
          const status = parts[4];
          
          const statusIcon = status === 'sent' ? '✅' : '❌';
          console.log(`${statusIcon} ${timestamp} | ${name} at ${company} | ${email} | ${status}`);
        }
      });
    } else {
      console.log('No activity logs found');
    }
  } catch (error) {
    console.log('❌ Error reading activity logs:', error.message);
  }
}

async function showLogs(type = 'all') {
  console.log(`📋 LOGS: ${type.toUpperCase()}`);
  console.log('='.repeat(30));
  
  const logFiles = {
    'all': PATHS.logs,
    'email': PATHS.logs,
    'errors': PATHS.errors,
    'health': PATHS.health,
    'stats': PATHS.stats
  };
  
  const logFile = logFiles[type] || PATHS.logs;
  
  try {
    if (await fs.pathExists(logFile)) {
      const content = await fs.readFile(logFile, 'utf-8');
      const lines = content.split('\n');
      const recentLines = lines.slice(-21); // Last 20 entries + header
      
      recentLines.forEach((line, index) => {
        if (line.trim()) {
          if (index === 0) {
            console.log('\n' + line); // Header
            console.log('-'.repeat(line.length));
          } else {
            console.log(line);
          }
        }
      });
    } else {
      console.log(`Log file not found: ${logFile}`);
    }
  } catch (error) {
    console.error(`❌ Error reading logs: ${error.message}`);
  }
}

async function runHealthCheck() {
  console.log('🔍 PERFORMING HEALTH CHECK');
  console.log('='.repeat(30));
  
  try {
    const health = await performHealthCheck();
    console.log('\n📊 HEALTH CHECK RESULTS:');
    console.log(`Overall: ${health.status}`);
    console.log(`Gemini AI: ${health.geminiAI}`);
    console.log(`Resend API: ${health.resendAPI}`);
    console.log(`Prospects: ${health.prospects}`);
    console.log(`Emails Today: ${health.emailsSentToday}`);
    
    if (health.errors.length > 0) {
      console.log('\n❌ ERRORS:');
      health.errors.forEach(error => console.log(`   • ${error}`));
    } else {
      console.log('\n✅ All systems healthy!');
    }
  } catch (error) {
    console.error('❌ Health check failed:', error.message);
  }
}

async function runDailyJob() {
  console.log('🚀 RUNNING DAILY EMAIL JOB');
  console.log('='.repeat(30));
  console.log('This will process prospects and send emails...\n');
  
  try {
    await dailyJob();
  } catch (error) {
    console.error('❌ Daily job failed:', error.message);
  }
}

async function showHelp() {
  console.log('🎯 EMAIL AUTOMATION AGENT - MANAGEMENT COMMANDS');
  console.log('='.repeat(55));
  console.log('');
  console.log('📊 MONITORING:');
  console.log('  node manage.js status        Show current status and metrics');
  console.log('  node manage.js health        Run health check');
  console.log('  node manage.js logs [type]   Show logs (all, email, errors, health, stats)');
  console.log('');
  console.log('🚀 OPERATIONS:');
  console.log('  node manage.js run           Run daily email job manually');
  console.log('  node manage.js test          Test single email send');
  console.log('');
  console.log('📂 DATA:');
  console.log('  node manage.js prospects     Show prospects summary');
  console.log('  node manage.js stats         Show email statistics');
  console.log('');
  console.log('⚙️  CONFIGURATION:');
  console.log('  node manage.js config        Show current configuration');
  console.log('  node manage.js env           Show environment variables');
  console.log('');
  console.log('📖 EXAMPLES:');
  console.log('  node manage.js status        # Show full dashboard');
  console.log('  node manage.js logs errors   # Show error logs only');
  console.log('  node manage.js run           # Send emails now');
  console.log('');
  console.log('📁 Log files located in: ./data/');
  console.log('⏰ Scheduled runs: Daily at 10:00 AM EST');
}

async function showProspects() {
  console.log('👥 PROSPECTS SUMMARY');
  console.log('='.repeat(20));
  
  try {
    const { loadProspects, getUnsentProspects } = require('./index-production');
    
    const allProspects = await loadProspects();
    const unsentProspects = await getUnsentProspects();
    
    console.log(`\n📊 OVERVIEW:`);
    console.log(`Total Prospects: ${allProspects.length}`);
    console.log(`Unsent: ${unsentProspects.length}`);
    console.log(`Sent: ${allProspects.length - unsentProspects.length}`);
    
    if (unsentProspects.length > 0) {
      console.log('\n📋 NEXT TO SEND:');
      unsentProspects.slice(0, 5).forEach((prospect, index) => {
        console.log(`${index + 1}. ${prospect.name} at ${prospect.company} (${prospect.email})`);
      });
      
      if (unsentProspects.length > 5) {
        console.log(`... and ${unsentProspects.length - 5} more`);
      }
    }
    
    // Industry breakdown
    const industries = {};
    allProspects.forEach(prospect => {
      industries[prospect.industry] = (industries[prospect.industry] || 0) + 1;
    });
    
    console.log('\n🏢 BY INDUSTRY:');
    Object.entries(industries).forEach(([industry, count]) => {
      console.log(`${industry}: ${count}`);
    });
    
  } catch (error) {
    console.error('❌ Error loading prospects:', error.message);
  }
}

async function showStats() {
  console.log('📈 EMAIL STATISTICS');
  console.log('='.repeat(20));
  
  try {
    if (await fs.pathExists(PATHS.stats)) {
      const content = await fs.readFile(PATHS.stats, 'utf-8');
      const lines = content.split('\n').filter(line => line.length > 0);
      
      if (lines.length > 1) {
        console.log('\n📊 RECENT PERFORMANCE:');
        const header = lines[0];
        const recentData = lines.slice(-8); // Last 7 days
        
        console.log(header);
        console.log('-'.repeat(header.length));
        recentData.forEach(line => console.log(line));
      } else {
        console.log('No statistics available yet');
      }
    } else {
      console.log('Statistics file not found - run some email jobs first');
    }
  } catch (error) {
    console.error('❌ Error reading statistics:', error.message);
  }
}

async function showConfig() {
  console.log('⚙️  CURRENT CONFIGURATION');
  console.log('='.repeat(25));
  
  console.log(`\n📧 EMAIL SETTINGS:`);
  console.log(`Daily Limit: ${PRODUCTION_CONFIG.dailyEmailLimit}`);
  console.log(`Monthly Limit: ${PRODUCTION_CONFIG.monthlyEmailLimit}`);
  console.log(`Email Delay: ${PRODUCTION_CONFIG.emailDelayMs / 1000}s`);
  console.log(`Retry Attempts: ${PRODUCTION_CONFIG.retryAttempts}`);
  console.log(`Hourly Rate Limit: ${PRODUCTION_CONFIG.maxEmailsPerHour}`);
  
  console.log(`\n🔄 FOLLOW-UP SETTINGS:`);
  console.log(`Follow-up Delay: ${PRODUCTION_CONFIG.followUpDelayDays} days`);
  console.log(`Max Follow-ups: ${PRODUCTION_CONFIG.maxFollowUps}`);
  
  console.log(`\n📧 EMAIL CONTENT:`);
  console.log(`From Email: ${PRODUCTION_CONFIG.fromEmail}`);
  console.log(`From Name: ${PRODUCTION_CONFIG.fromName}`);
  console.log(`Calendar Link: ${PRODUCTION_CONFIG.calLink}`);
  
  console.log(`\n🔧 SYSTEM:`);
  console.log(`Environment: ${PRODUCTION_CONFIG.NODE_ENV}`);
  console.log(`Health Check Interval: ${PRODUCTION_CONFIG.healthCheckInterval / 60000} minutes`);
}

async function showEnv() {
  console.log('🔧 ENVIRONMENT VARIABLES');
  console.log('='.repeat(25));
  
  const envVars = [
    'NODE_ENV',
    'GEMINI_API_KEY',
    'RESEND_API_KEY', 
    'FROM_EMAIL',
    'FROM_NAME',
    'CAL_LINK',
    'DAILY_EMAIL_LIMIT',
    'EMAIL_DELAY_MS'
  ];
  
  envVars.forEach(varName => {
    const value = process.env[varName];
    if (value) {
      // Hide sensitive data
      if (varName.includes('KEY')) {
        console.log(`${varName}: ${value.substring(0, 8)}...${value.slice(-4)}`);
      } else {
        console.log(`${varName}: ${value}`);
      }
    } else {
      console.log(`${varName}: (not set)`);
    }
  });
}

// Main command handler
async function main() {
  switch (command) {
    case 'status':
      await showStatus();
      break;
    case 'health':
      await runHealthCheck();
      break;
    case 'logs':
      await showLogs(args[1]);
      break;
    case 'run':
      await runDailyJob();
      break;
    case 'prospects':
      await showProspects();
      break;
    case 'stats':
      await showStats();
      break;
    case 'config':
      await showConfig();
      break;
    case 'env':
      await showEnv();
      break;
    case 'help':
    case '--help':
    case '-h':
      await showHelp();
      break;
    default:
      if (!command) {
        await showStatus(); // Default to status if no command
      } else {
        console.log(`❌ Unknown command: ${command}`);
        console.log('Run "node manage.js help" for available commands');
      }
  }
}

// Run the management command
if (require.main === module) {
  main().catch(error => {
    console.error('❌ Management command failed:', error.message);
    process.exit(1);
  });
}

module.exports = {
  showStatus,
  runHealthCheck,
  showLogs,
  runDailyJob,
  showProspects,
  showStats,
  showConfig
};
