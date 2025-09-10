#!/usr/bin/env node

const { 
  performHealthCheck,
  generateMessage,
  sendEmail,
  loadProspects,
  PRODUCTION_CONFIG,
  checkRateLimit
} = require('./index-production');
require('dotenv').config();

// Comprehensive production testing suite
class ProductionTester {
  constructor() {
    this.testResults = {
      passed: 0,
      failed: 0,
      tests: []
    };
  }

  log(message, type = 'info') {
    const timestamp = new Date().toLocaleTimeString();
    const icons = { info: '📝', success: '✅', error: '❌', warning: '⚠️' };
    console.log(`${icons[type]} [${timestamp}] ${message}`);
  }

  async runTest(name, testFn) {
    this.log(`Testing: ${name}`, 'info');
    
    try {
      const startTime = Date.now();
      const result = await testFn();
      const duration = Date.now() - startTime;
      
      this.testResults.passed++;
      this.testResults.tests.push({
        name,
        status: 'PASSED',
        duration,
        result
      });
      
      this.log(`✅ ${name} - PASSED (${duration}ms)`, 'success');
      return result;
    } catch (error) {
      this.testResults.failed++;
      this.testResults.tests.push({
        name,
        status: 'FAILED', 
        error: error.message
      });
      
      this.log(`❌ ${name} - FAILED: ${error.message}`, 'error');
      return null;
    }
  }

  // Test environment configuration
  async testEnvironment() {
    return this.runTest('Environment Configuration', async () => {
      const requiredVars = [
        'GEMINI_API_KEY',
        'RESEND_API_KEY'
      ];
      
      const missing = requiredVars.filter(varName => !process.env[varName]);
      
      if (missing.length > 0) {
        throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
      }

      const optionalVars = {
        'FROM_EMAIL': process.env.FROM_EMAIL || 'onboarding@resend.dev',
        'FROM_NAME': process.env.FROM_NAME || 'Kennedy Kawacuka',
        'CAL_LINK': process.env.CAL_LINK || 'https://cal.com/kennedy-kawacuka'
      };

      return {
        required: requiredVars.map(v => `${v}: Present`),
        optional: Object.entries(optionalVars).map(([k, v]) => `${k}: ${v}`)
      };
    });
  }

  // Test system health
  async testSystemHealth() {
    return this.runTest('System Health Check', async () => {
      const health = await performHealthCheck();
      
      if (health.status !== 'healthy') {
        throw new Error(`System unhealthy: ${health.errors.join(', ')}`);
      }
      
      if (health.geminiAI !== 'healthy') {
        throw new Error('Gemini AI health check failed');
      }
      
      if (health.resendAPI !== 'healthy') {
        throw new Error('Resend API health check failed');
      }

      return {
        status: health.status,
        geminiAI: health.geminiAI,
        resendAPI: health.resendAPI,
        prospects: health.prospects
      };
    });
  }

  // Test prospect data loading
  async testProspectLoading() {
    return this.runTest('Prospect Data Loading', async () => {
      const prospects = await loadProspects();
      
      if (prospects.length === 0) {
        throw new Error('No prospects found in data/prospects.csv');
      }

      // Validate first prospect structure
      const firstProspect = prospects[0];
      const requiredFields = ['name', 'email', 'company'];
      
      for (const field of requiredFields) {
        if (!firstProspect[field]) {
          throw new Error(`Missing required field '${field}' in prospect data`);
        }
      }

      // Check for email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      const invalidEmails = prospects.filter(p => !emailRegex.test(p.email));
      
      if (invalidEmails.length > 0) {
        throw new Error(`Invalid email formats found: ${invalidEmails.length} prospects`);
      }

      return {
        totalProspects: prospects.length,
        sampleProspect: {
          name: firstProspect.name,
          company: firstProspect.company,
          email: firstProspect.email.replace(/(.{3}).*(@.*)/, '$1***$2') // Mask email
        },
        validation: 'All prospects have valid email formats'
      };
    });
  }

  // Test AI message generation
  async testMessageGeneration() {
    return this.runTest('AI Message Generation', async () => {
      const testProspect = {
        name: 'John Smith',
        company: 'TechCorp Solutions',
        industry: 'Technology',
        role: 'CEO'
      };

      const message = await generateMessage(testProspect);
      
      if (!message || message.length < 50) {
        throw new Error('Generated message too short or empty');
      }

      if (message.length > 1000) {
        throw new Error('Generated message too long');
      }

      // Check for personalization
      if (!message.includes(testProspect.name) && !message.includes(testProspect.company)) {
        throw new Error('Message lacks personalization');
      }

      // Check for common AI placeholders that shouldn't be there
      const placeholders = ['[Your Name]', '[Company]', '[bracket', 'placeholder'];
      const hasPlaceholders = placeholders.some(p => message.toLowerCase().includes(p.toLowerCase()));
      
      if (hasPlaceholders) {
        throw new Error('Message contains placeholder text');
      }

      return {
        messageLength: message.length,
        personalized: message.includes(testProspect.name) || message.includes(testProspect.company),
        preview: message.substring(0, 100) + '...'
      };
    });
  }

  // Test rate limiting
  async testRateLimit() {
    return this.runTest('Rate Limiting', async () => {
      const rateLimitCheck = checkRateLimit();
      
      return {
        allowed: rateLimitCheck.allowed,
        reason: rateLimitCheck.reason || 'Within limits',
        dailyLimit: PRODUCTION_CONFIG.dailyEmailLimit,
        monthlyLimit: PRODUCTION_CONFIG.monthlyEmailLimit,
        hourlyLimit: PRODUCTION_CONFIG.maxEmailsPerHour
      };
    });
  }

  // Test configuration validation
  async testConfiguration() {
    return this.runTest('Configuration Validation', async () => {
      const config = PRODUCTION_CONFIG;
      
      // Validate numeric configs
      const numericConfigs = [
        'dailyEmailLimit',
        'monthlyEmailLimit',
        'emailDelayMs',
        'retryAttempts',
        'maxEmailsPerHour'
      ];
      
      for (const configKey of numericConfigs) {
        if (typeof config[configKey] !== 'number' || config[configKey] <= 0) {
          throw new Error(`Invalid configuration for ${configKey}: ${config[configKey]}`);
        }
      }

      // Validate URL format for calendar link
      try {
        new URL(config.calLink);
      } catch {
        throw new Error(`Invalid calendar link URL: ${config.calLink}`);
      }

      // Validate email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(config.fromEmail)) {
        throw new Error(`Invalid from email format: ${config.fromEmail}`);
      }

      return {
        dailyEmailLimit: config.dailyEmailLimit,
        monthlyEmailLimit: config.monthlyEmailLimit,
        emailDelayMs: config.emailDelayMs,
        fromEmail: config.fromEmail,
        calLink: config.calLink
      };
    });
  }

  // Test email sending (only if --send-test flag is provided)
  async testEmailSending() {
    const shouldSendTest = process.argv.includes('--send-test');
    
    if (!shouldSendTest) {
      this.log('⏭️  Skipping email send test (use --send-test to enable)', 'warning');
      return null;
    }

    return this.runTest('Email Sending', async () => {
      const testProspect = {
        name: 'Production Test',
        company: 'Test Company',
        industry: 'Technology',
        role: 'Test'
      };

      const message = await generateMessage(testProspect);
      const subject = '🧪 Production Test Email - ' + new Date().toLocaleTimeString();
      
      // This will only work if domain is verified or sending to your own email
      const result = await sendEmail(
        PRODUCTION_CONFIG.fromEmail.replace(/^[^@]+/, 'test'), // Try to send to test@yourdomain
        subject,
        message,
        testProspect
      );

      return {
        success: result.success,
        messageId: result.messageId,
        deliveryTime: result.deliveryTime
      };
    });
  }

  // Run all tests
  async runAllTests() {
    console.log('🚀 STARTING PRODUCTION READINESS TESTS');
    console.log('='.repeat(50));
    console.log('');
    
    const startTime = Date.now();

    // Run all tests
    await this.testEnvironment();
    await this.testConfiguration();
    await this.testSystemHealth();
    await this.testProspectLoading();
    await this.testMessageGeneration();
    await this.testRateLimit();
    await this.testEmailSending();

    const totalTime = Date.now() - startTime;

    // Display results
    console.log('\n');
    console.log('📊 TEST RESULTS SUMMARY');
    console.log('='.repeat(30));
    console.log(`✅ Passed: ${this.testResults.passed}`);
    console.log(`❌ Failed: ${this.testResults.failed}`);
    console.log(`⏱️  Total Time: ${totalTime}ms`);
    console.log('');

    // Detailed results
    if (this.testResults.failed > 0) {
      console.log('❌ FAILED TESTS:');
      this.testResults.tests
        .filter(test => test.status === 'FAILED')
        .forEach(test => {
          console.log(`   • ${test.name}: ${test.error}`);
        });
      console.log('');
    }

    // Production readiness assessment
    const readinessScore = (this.testResults.passed / (this.testResults.passed + this.testResults.failed)) * 100;
    
    console.log('🎯 PRODUCTION READINESS ASSESSMENT');
    console.log('─'.repeat(35));
    
    if (readinessScore === 100) {
      console.log('✅ READY FOR PRODUCTION! All tests passed.');
      console.log('🚀 Your email automation agent is fully operational.');
      console.log('');
      console.log('📋 NEXT STEPS:');
      console.log('1. Add real prospects to data/prospects.csv');
      console.log('2. Run: node manage.js run (to send emails manually)');
      console.log('3. Run: node index-production.js (to start scheduled agent)');
      console.log('4. Monitor: node manage.js status');
    } else if (readinessScore >= 80) {
      console.log('⚠️  MOSTLY READY - Some issues need attention.');
      console.log('🔧 Fix the failed tests above before production deployment.');
    } else {
      console.log('❌ NOT READY FOR PRODUCTION - Critical issues found.');
      console.log('🚨 Address all failed tests before proceeding.');
    }

    console.log(`📊 Readiness Score: ${readinessScore.toFixed(1)}%`);
    
    return readinessScore === 100;
  }

  // Quick health check (subset of tests)
  async quickHealthCheck() {
    console.log('⚡ QUICK HEALTH CHECK');
    console.log('='.repeat(20));
    
    await this.testEnvironment();
    await this.testSystemHealth();
    await this.testRateLimit();

    const allPassed = this.testResults.failed === 0;
    
    if (allPassed) {
      console.log('\n✅ System is healthy and ready!');
    } else {
      console.log('\n❌ System issues detected. Run full test for details.');
    }

    return allPassed;
  }
}

// Command line interface
async function main() {
  const tester = new ProductionTester();
  const command = process.argv[2];

  switch (command) {
    case 'quick':
      await tester.quickHealthCheck();
      break;
    case 'full':
    default:
      await tester.runAllTests();
      break;
  }
}

// Run tests if this file is executed directly
if (require.main === module) {
  main().catch(error => {
    console.error('❌ Testing failed:', error.message);
    process.exit(1);
  });
}

module.exports = ProductionTester;
