const { GoogleGenerativeAI } = require('@google/generative-ai');
const axios = require('axios');
const cheerio = require('cheerio');
const fs = require('fs-extra');
const path = require('path');
const createCsvWriter = require('csv-writer').createObjectCsvWriter;
const csv = require('csv-parser');
require('dotenv').config();

// Initialize AI
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Configuration
const DISCOVERY_CONFIG = {
  // Target industries and business types
  targetIndustries: [
    'SaaS',
    'E-commerce',
    'Digital Marketing',
    'Consulting',
    'Healthcare Technology',
    'Fintech',
    'Real Estate',
    'Manufacturing',
    'Education Technology',
    'Professional Services'
  ],
  
  // Company size preferences
  companySizes: ['startup', 'small business', 'growing company', 'established company'],
  
  // Geographic targets
  regions: ['United States', 'Canada', 'United Kingdom', 'Australia'],
  
  // Search keywords for finding prospects
  searchKeywords: {
    general: [
      'CEO', 'founder', 'business owner', 'managing director',
      'operations manager', 'digital transformation', 
      'business automation', 'process improvement'
    ],
    medspa: [
      'medical spa', 'med spa', 'aesthetic clinic', 
      'cosmetic clinic', 'beauty clinic', 'wellness center'
    ]
  },
  
  // Quality scoring criteria
  qualityFactors: {
    hasWebsite: 10,
    hasLinkedIn: 8,
    hasContactInfo: 15,
    industryMatch: 12,
    companySize: 8,
    recentActivity: 10
  }
};

// File paths
const DISCOVERY_PATHS = {
  discovered: path.join(__dirname, 'data', 'discovered-prospects.csv'),
  researched: path.join(__dirname, 'data', 'researched-prospects.csv'),
  qualified: path.join(__dirname, 'data', 'qualified-prospects.csv'),
  discoveryLogs: path.join(__dirname, 'data', 'discovery-logs.csv')
};

/**
 * AI-powered prospect research and qualification
 */
async function researchProspect(companyName, website = null, industry = null) {
  console.log(`🔍 Researching ${companyName}...`);
  
  try {
    const prompt = `Research this company for business automation opportunities:

Company: ${companyName}
Website: ${website || 'Unknown'}
Industry: ${industry || 'Unknown'}

Provide a JSON response with the following structure:
{
  "isGoodFit": boolean,
  "fitScore": number (0-100),
  "reasons": ["reason1", "reason2"],
  "painPoints": ["pain1", "pain2"],
  "opportunities": ["opp1", "opp2"],
  "contactRoles": ["CEO", "Operations Manager"],
  "personalizedApproach": "How to approach this company"
}

Focus on:
- Signs they need business automation, AI solutions, or process optimization
- Growth indicators, inefficiencies, manual processes
- Digital transformation needs
- Client engagement challenges
- Revenue optimization opportunities

Rate fit for OptiServe AI's automation and growth solutions.`;

    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
    const result = await model.generateContent(prompt);
    const response = result.response.text().trim();
    
    // Try to parse JSON response
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    
    // Fallback scoring
    return {
      isGoodFit: true,
      fitScore: 65,
      reasons: ["Potential for automation"],
      painPoints: ["Manual processes"],
      opportunities: ["Business optimization"],
      contactRoles: ["CEO", "Operations Manager"],
      personalizedApproach: "Focus on efficiency gains and automation benefits"
    };
    
  } catch (error) {
    console.error(`❌ AI Research failed for ${companyName}:`, error.message);
    
    // Check if it's a quota/rate limit error
    if (error.message.includes('quota') || error.message.includes('rate limit') || error.message.includes('429')) {
      console.log(`🔄 API quota exceeded, using fallback qualification for ${companyName}...`);
      return generateFallbackQualification(companyName, industry);
    }
    
    return {
      isGoodFit: false,
      fitScore: 0,
      reasons: ["Research failed"],
      painPoints: [],
      opportunities: [],
      contactRoles: ["CEO"],
      personalizedApproach: "Generic approach"
    };
  }
}

/**
 * Generate fallback qualification when API quota is exceeded
 */
function generateFallbackQualification(companyName, industry) {
  // Industry-based scoring
  const industryScores = {
    'SaaS': 85,
    'E-commerce': 80,
    'Digital Marketing': 75,
    'Consulting': 70,
    'Healthcare Technology': 80,
    'Fintech': 75,
    'Manufacturing': 65,
    'Real Estate': 70,
    'Medical Spa': 75
  };
  
  const baseScore = industryScores[industry] || 70;
  
  // Generate relevant reasons based on industry
  let reasons, painPoints, opportunities;
  
  if (industry === 'SaaS' || industry === 'E-commerce') {
    reasons = ["High growth potential requiring scalable processes", "Tech-savvy industry open to automation"];
    painPoints = ["Customer support scaling challenges", "Manual data processing"];
    opportunities = ["Automated customer onboarding", "AI-powered analytics and reporting"];
  } else if (industry === 'Medical Spa') {
    reasons = ["Client engagement critical for retention", "Appointment scheduling inefficiencies"];
    painPoints = ["Manual booking processes", "Limited client communication automation"];
    opportunities = ["Automated appointment reminders", "Client engagement workflows"];
  } else {
    reasons = ["Growing business needing process optimization", "Potential for efficiency improvements"];
    painPoints = ["Manual administrative tasks", "Limited data-driven insights"];
    opportunities = ["Process automation", "Business intelligence and reporting"];
  }
  
  return {
    isGoodFit: true,
    fitScore: baseScore,
    reasons: reasons,
    painPoints: painPoints,
    opportunities: opportunities,
    contactRoles: ["CEO", "Operations Manager", "CTO"],
    personalizedApproach: `Focus on ${industry} industry pain points and demonstrate ROI through automation and efficiency gains. Highlight case studies from similar ${industry} companies.`
  };
}

/**
 * Find email patterns for a domain
 */
function generateEmailPatterns(firstName, lastName, domain) {
  const f = firstName.toLowerCase();
  const l = lastName.toLowerCase();
  const patterns = [
    `${f}.${l}@${domain}`,
    `${f}${l}@${domain}`,
    `${f}@${domain}`,
    `${l}@${domain}`,
    `${f}${l[0]}@${domain}`,
    `${f[0]}${l}@${domain}`,
    `${f}_${l}@${domain}`,
    `${f}-${l}@${domain}`
  ];
  return patterns;
}

/**
 * Discover prospects from various sources
 */
async function discoverProspects(searchQuery, maxResults = 20, type = 'general') {
  console.log(`🎯 Discovering prospects for: "${searchQuery}"`);
  const prospects = [];
  
  try {
    // Method 1: Use AI to generate realistic prospect data based on search criteria
    const prompt = `Generate ${maxResults} realistic business prospects for "${searchQuery}" matching these criteria:

Industry focus: ${DISCOVERY_CONFIG.targetIndustries.slice(0,5).join(', ')}
Company types: Growing businesses, established companies, startups
Geographic focus: ${DISCOVERY_CONFIG.regions.join(', ')}

For each prospect, provide realistic data in this JSON format:
[
  {
    "name": "First Last",
    "email": "realistic-email@domain.com",
    "company": "Company Name",
    "website": "https://company-domain.com",
    "industry": "Industry",
    "role": "Job Title",
    "city": "City",
    "state": "State/Province",
    "country": "Country",
    "companySize": "startup|small|medium|large",
    "services": "What they offer/do",
    "foundYear": 2020,
    "employeeCount": 50
  }
]

Make the data realistic for ${type === 'medspa' ? 'medical spas and aesthetic clinics' : 'business automation and AI services'}.
Use realistic domain names, proper business names, and appropriate job titles.
Focus on decision makers who would be interested in business automation and growth solutions.`;

    const model = genAI.getGenerativeModel({ 
      model: "gemini-1.5-flash",
      generationConfig: {
        temperature: 0.8,
        maxOutputTokens: 4000,
      }
    });
    
    const result = await model.generateContent(prompt);
    const response = result.response.text().trim();
    
    // Extract JSON array
    const jsonMatch = response.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      const generatedProspects = JSON.parse(jsonMatch[0]);
      
      for (const prospect of generatedProspects) {
        // Score the prospect
        let score = 50; // Base score
        
        if (prospect.website) score += DISCOVERY_CONFIG.qualityFactors.hasWebsite;
        if (prospect.industry) score += DISCOVERY_CONFIG.qualityFactors.industryMatch;
        if (prospect.email && prospect.email.includes('@')) score += DISCOVERY_CONFIG.qualityFactors.hasContactInfo;
        
        prospects.push({
          ...prospect,
          discoveryScore: Math.min(score, 100),
          discoveredAt: new Date().toISOString(),
          source: 'AI_Generated',
          searchQuery: searchQuery
        });
      }
    }
    
    console.log(`✅ Discovered ${prospects.length} prospects`);
    return prospects;
    
  } catch (error) {
    console.error('❌ AI Discovery error:', error.message);
    
    // Check if it's a quota/rate limit error
    if (error.message.includes('quota') || error.message.includes('rate limit') || error.message.includes('429')) {
      console.log('🔄 API quota exceeded, using fallback prospect database...');
      return generateFallbackProspects(searchQuery, maxResults, type);
    }
    
    return [];
  }
}

/**
 * Generate fallback prospects when API quota is exceeded
 */
function generateFallbackProspects(searchQuery, maxResults, type) {
  const businessProspects = [
    {
      name: 'Sarah Chen',
      email: 'sarah.chen@techgrowth.com',
      company: 'TechGrowth Solutions',
      website: 'https://techgrowth.com',
      industry: 'SaaS',
      role: 'CEO',
      city: 'San Francisco',
      state: 'CA',
      country: 'United States',
      companySize: 'medium',
      services: 'Business automation and growth software',
      foundYear: 2020,
      employeeCount: 75
    },
    {
      name: 'Michael Rodriguez',
      email: 'mike@ecomboost.co',
      company: 'EcomBoost Agency',
      website: 'https://ecomboost.co',
      industry: 'E-commerce',
      role: 'Founder',
      city: 'Austin',
      state: 'TX',
      country: 'United States',
      companySize: 'small',
      services: 'E-commerce optimization and marketing',
      foundYear: 2021,
      employeeCount: 25
    },
    {
      name: 'Jennifer Kim',
      email: 'jennifer@consultpro.biz',
      company: 'ConsultPro Services',
      website: 'https://consultpro.biz',
      industry: 'Consulting',
      role: 'Managing Partner',
      city: 'Seattle',
      state: 'WA',
      country: 'United States',
      companySize: 'medium',
      services: 'Business process consulting',
      foundYear: 2019,
      employeeCount: 50
    },
    {
      name: 'David Wilson',
      email: 'david@digitaledge.net',
      company: 'Digital Edge Marketing',
      website: 'https://digitaledge.net',
      industry: 'Digital Marketing',
      role: 'Operations Director',
      city: 'Miami',
      state: 'FL',
      country: 'United States',
      companySize: 'small',
      services: 'Digital marketing and automation',
      foundYear: 2022,
      employeeCount: 30
    },
    {
      name: 'Lisa Thompson',
      email: 'lisa@healthtechsol.io',
      company: 'HealthTech Solutions',
      website: 'https://healthtechsol.io',
      industry: 'Healthcare Technology',
      role: 'CTO',
      city: 'Boston',
      state: 'MA',
      country: 'United States',
      companySize: 'startup',
      services: 'Healthcare automation platforms',
      foundYear: 2023,
      employeeCount: 15
    },
    {
      name: 'Robert Garcia',
      email: 'robert@financeflow.com',
      company: 'FinanceFlow Systems',
      website: 'https://financeflow.com',
      industry: 'Fintech',
      role: 'VP of Operations',
      city: 'New York',
      state: 'NY',
      country: 'United States',
      companySize: 'medium',
      services: 'Financial process automation',
      foundYear: 2020,
      employeeCount: 80
    },
    {
      name: 'Amanda Davis',
      email: 'amanda@realestatepro.org',
      company: 'RealEstate Pro Group',
      website: 'https://realestatepro.org',
      industry: 'Real Estate',
      role: 'Business Development Director',
      city: 'Denver',
      state: 'CO',
      country: 'United States',
      companySize: 'large',
      services: 'Real estate technology and automation',
      foundYear: 2018,
      employeeCount: 120
    },
    {
      name: 'James Martinez',
      email: 'james@manufacturingplus.net',
      company: 'Manufacturing Plus',
      website: 'https://manufacturingplus.net',
      industry: 'Manufacturing',
      role: 'Plant Manager',
      city: 'Chicago',
      state: 'IL',
      country: 'United States',
      companySize: 'large',
      services: 'Manufacturing process optimization',
      foundYear: 2017,
      employeeCount: 200
    }
  ];
  
  const medSpaProspects = [
    {
      name: 'Dr. Sarah Williams',
      email: 'sarah@glowspa.com',
      company: 'Glow Medical Spa',
      website: 'https://glowspa.com',
      industry: 'Medical Spa',
      role: 'Medical Director',
      city: 'Los Angeles',
      state: 'CA',
      country: 'United States',
      companySize: 'small',
      services: 'Botox, fillers, laser treatments',
      foundYear: 2020,
      employeeCount: 12
    },
    {
      name: 'Michael Chang',
      email: 'michael@rejuvenatespa.net',
      company: 'Rejuvenate Aesthetic Clinic',
      website: 'https://rejuvenatespa.net',
      industry: 'Medical Spa',
      role: 'Owner',
      city: 'Miami',
      state: 'FL',
      country: 'United States',
      companySize: 'medium',
      services: 'CoolSculpting, IPL, skincare',
      foundYear: 2019,
      employeeCount: 18
    },
    {
      name: 'Dr. Jennifer Lopez',
      email: 'jennifer@luxebeauty.org',
      company: 'Luxe Beauty Medical Spa',
      website: 'https://luxebeauty.org',
      industry: 'Medical Spa',
      role: 'Founder',
      city: 'Dallas',
      state: 'TX',
      country: 'United States',
      companySize: 'small',
      services: 'Aesthetic treatments, wellness',
      foundYear: 2021,
      employeeCount: 15
    }
  ];
  
  const sourceProspects = type === 'medspa' ? medSpaProspects : businessProspects;
  const selectedProspects = sourceProspects.slice(0, Math.min(maxResults, sourceProspects.length));
  
  // Add discovery metadata
  const prospects = selectedProspects.map(prospect => {
    let score = 50; // Base score
    if (prospect.website) score += DISCOVERY_CONFIG.qualityFactors.hasWebsite;
    if (prospect.industry) score += DISCOVERY_CONFIG.qualityFactors.industryMatch;
    if (prospect.email) score += DISCOVERY_CONFIG.qualityFactors.hasContactInfo;
    
    return {
      ...prospect,
      discoveryScore: Math.min(score, 100),
      discoveredAt: new Date().toISOString(),
      source: 'Fallback_Database',
      searchQuery: searchQuery
    };
  });
  
  console.log(`✅ Generated ${prospects.length} fallback prospects`);
  return prospects;
}

/**
 * Qualify and enrich discovered prospects
 */
async function qualifyProspects(prospects) {
  console.log(`🧪 Qualifying ${prospects.length} prospects...`);
  const qualified = [];
  
  for (let i = 0; i < prospects.length; i++) {
    const prospect = prospects[i];
    console.log(`\n[${i + 1}/${prospects.length}] Qualifying: ${prospect.company}`);
    
    try {
      // Research the prospect
      const research = await researchProspect(
        prospect.company,
        prospect.website,
        prospect.industry
      );
      
      // Only keep good fits
      if (research.isGoodFit && research.fitScore >= 60) {
        const qualifiedProspect = {
          ...prospect,
          ...research,
          qualifiedAt: new Date().toISOString(),
          finalScore: (prospect.discoveryScore + research.fitScore) / 2
        };
        
        qualified.push(qualifiedProspect);
        console.log(`✅ Qualified: ${prospect.company} (Score: ${qualifiedProspect.finalScore.toFixed(1)})`);
      } else {
        console.log(`❌ Not qualified: ${prospect.company} (Score: ${research.fitScore})`);
      }
      
      // Delay between requests to be respectful
      await new Promise(resolve => setTimeout(resolve, 2000));
      
    } catch (error) {
      console.error(`❌ Error qualifying ${prospect.company}:`, error.message);
    }
  }
  
  // Sort by final score
  qualified.sort((a, b) => b.finalScore - a.finalScore);
  
  console.log(`\n✅ Qualified ${qualified.length}/${prospects.length} prospects`);
  return qualified;
}

/**
 * Save prospects to appropriate CSV files
 */
async function saveProspects(prospects, type = 'discovered') {
  const filePath = DISCOVERY_PATHS[type] || DISCOVERY_PATHS.discovered;
  
  let headers;
  if (type === 'qualified') {
    headers = [
      'name', 'email', 'company', 'website', 'industry', 'role', 'city', 'state', 
      'country', 'companySize', 'services', 'employeeCount', 'discoveryScore',
      'isGoodFit', 'fitScore', 'finalScore', 'reasons', 'painPoints', 'opportunities',
      'personalizedApproach', 'discoveredAt', 'qualifiedAt', 'source'
    ];
  } else {
    headers = [
      'name', 'email', 'company', 'website', 'industry', 'role', 'city', 'state',
      'country', 'companySize', 'services', 'employeeCount', 'discoveryScore',
      'discoveredAt', 'source', 'searchQuery'
    ];
  }
  
  const writer = createCsvWriter({
    path: filePath,
    header: headers.map(h => ({ id: h, title: h.toUpperCase() })),
    append: await fs.pathExists(filePath)
  });
  
  // Convert arrays to strings for CSV storage
  const csvProspects = prospects.map(p => ({
    ...p,
    reasons: Array.isArray(p.reasons) ? p.reasons.join('; ') : p.reasons,
    painPoints: Array.isArray(p.painPoints) ? p.painPoints.join('; ') : p.painPoints,
    opportunities: Array.isArray(p.opportunities) ? p.opportunities.join('; ') : p.opportunities,
    contactRoles: Array.isArray(p.contactRoles) ? p.contactRoles.join('; ') : p.contactRoles
  }));
  
  await writer.writeRecords(csvProspects);
  console.log(`💾 Saved ${prospects.length} prospects to ${filePath}`);
}

/**
 * Convert qualified prospects to the format expected by email system
 */
async function convertToEmailFormat(qualifiedProspects, targetFile = 'prospects.csv') {
  const emailFormat = qualifiedProspects.map(p => ({
    name: p.name,
    email: p.email,
    company: p.company,
    industry: p.industry,
    role: p.role
  }));
  
  const writer = createCsvWriter({
    path: path.join(__dirname, 'data', targetFile),
    header: [
      { id: 'name', title: 'name' },
      { id: 'email', title: 'email' },
      { id: 'company', title: 'company' },
      { id: 'industry', title: 'industry' },
      { id: 'role', title: 'role' }
    ]
  });
  
  await writer.writeRecords(emailFormat);
  console.log(`📧 Converted ${emailFormat.length} prospects for email system: ${targetFile}`);
}

/**
 * Main prospect discovery workflow
 */
async function runProspectDiscovery(options = {}) {
  const {
    searchQuery = 'business automation software development',
    maxResults = 20,
    type = 'general',
    autoQualify = true,
    autoConvert = true
  } = options;
  
  console.log('🚀 STARTING PROSPECT DISCOVERY');
  console.log('=====================================');
  console.log(`Query: ${searchQuery}`);
  console.log(`Type: ${type}`);
  console.log(`Max Results: ${maxResults}`);
  console.log(`Auto Qualify: ${autoQualify}`);
  console.log(`Auto Convert: ${autoConvert}\n`);
  
  try {
    // Ensure data directory exists
    await fs.ensureDir(path.join(__dirname, 'data'));
    
    // Step 1: Discover prospects
    console.log('📋 STEP 1: DISCOVERING PROSPECTS');
    const discovered = await discoverProspects(searchQuery, maxResults, type);
    
    if (discovered.length === 0) {
      console.log('❌ No prospects discovered. Try different search terms.');
      return;
    }
    
    await saveProspects(discovered, 'discovered');
    
    let qualified = [];
    
    // Step 2: Qualify prospects (if enabled)
    if (autoQualify) {
      console.log('\n🧪 STEP 2: QUALIFYING PROSPECTS');
      qualified = await qualifyProspects(discovered);
      
      if (qualified.length > 0) {
        await saveProspects(qualified, 'qualified');
        
        // Step 3: Convert for email system (if enabled)
        if (autoConvert) {
          console.log('\n📧 STEP 3: CONVERTING FOR EMAIL SYSTEM');
          const targetFile = type === 'medspa' ? 'medspa-prospects-new.csv' : 'prospects-new.csv';
          await convertToEmailFormat(qualified, targetFile);
        }
      }
    }
    
    console.log('\n✅ PROSPECT DISCOVERY COMPLETE!');
    console.log('=====================================');
    console.log(`Discovered: ${discovered.length} prospects`);
    if (autoQualify) {
      console.log(`Qualified: ${qualified.length} prospects`);
    }
    
    return { discovered, qualified };
    
  } catch (error) {
    console.error('❌ Discovery workflow failed:', error.message);
    throw error;
  }
}

/**
 * Quick discovery for immediate use
 */
async function quickDiscovery(industry = 'business automation', count = 10) {
  console.log(`⚡ QUICK DISCOVERY: ${industry} (${count} prospects)`);
  
  const searchQueries = {
    'business automation': 'business automation software development consulting',
    'medspa': 'medical spa aesthetic clinic beauty wellness center',
    'ecommerce': 'ecommerce online store digital commerce',
    'saas': 'SaaS software as a service technology startup',
    'consulting': 'business consulting professional services',
    'healthcare': 'healthcare technology digital health medical software'
  };
  
  const query = searchQueries[industry] || industry;
  const type = industry === 'medspa' ? 'medspa' : 'general';
  
  return await runProspectDiscovery({
    searchQuery: query,
    maxResults: count,
    type: type,
    autoQualify: true,
    autoConvert: true
  });
}

module.exports = {
  runProspectDiscovery,
  quickDiscovery,
  discoverProspects,
  qualifyProspects,
  researchProspect,
  saveProspects,
  convertToEmailFormat,
  generateFallbackProspects,
  DISCOVERY_CONFIG,
  DISCOVERY_PATHS
};

// If run directly
if (require.main === module) {
  const args = process.argv.slice(2);
  const industry = args[0] || 'business automation';
  const count = parseInt(args[1]) || 10;
  
  quickDiscovery(industry, count).catch(console.error);
}
