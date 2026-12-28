/**
 * Incoming industry, revenue and employee values as Revenue Nomad's standard values, exactly as
 * they are in lib/tableFields.ts (RN_INDUSTRIES, RN_REVENUE, RN_EMPLOYEES). The lists never
 * change here. Whatever arrives (LinkedIn, Clay or Crunchbase industries, a seat-scan file, an
 * older label, a member's typing, "75", "$12M", "51-200", "1001-5000", "< $1M") is mapped to
 * the closest standard value, or to null when nothing fits: an unmappable value stays empty
 * rather than inventing one. Shared by server and client (no Node imports).
 *
 * Industries: today's 110 names map to themselves; other sources' names (SOURCE_NAMES) and our
 * earlier 28 tags (FAMILIES) map to a value, the company's own words picking between close ones;
 * then keyword rules. Revenue and employees are read as numbers or ranges and put in the band
 * holding the range's middle (geometric, so "$10M-$50M" is $20M–$50M and "51-200" is 51–200).
 */
import { RN_EMPLOYEES, RN_INDUSTRIES, RN_REVENUE } from "./tableFields";
import { selfDescribed } from "./about/synonyms";

const key = (raw: unknown) =>
  String(raw ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/* ---------- industries ---------- */

/**
 * Revenue Nomad's earlier 28 industry tags, and what each is on today's list. An earlier tag is
 * a family: the company's own words (its name and About, and the incoming industry) pick the
 * closest value in it, first rule that matches, else `def` (null: nothing is close enough, so the
 * industry stays empty). LinkedIn, Clay and Crunchbase industries are read through these too.
 */
const FAMILIES: Record<string, { def: string | null; rules: [RegExp, string][] }> = {
  Agriculture: { def: "Farming & Agribusiness", rules: [[/cannabis|hemp/, "Cannabis & Hemp"], [/agtech|ag tech|food innovation|technology|platform|software/, "AgTech & Food Innovation"]] },
  Arts: { def: "Media & Content", rules: [[/event|festival|concert|live|theater|theatre/, "Sports, Events & Live Entertainment"]] },
  Construction: {
    def: "General Contractors & Builders",
    rules: [
      [/subcontract|electrical|plumbing|roofing|hvac|concrete|painting|specialty trade|landscap/, "Specialty Trades & Subcontractors"],
      [/building materials|lumber|supply|supplies/, "Building Materials & Supply"],
      [/remodel|renovation|handyman|home services|home improvement/, "Home Services"],
      [/architect|engineering firm|civil engineering/, "Architecture, Engineering & Design"],
    ],
  },
  "Consumer Goods": {
    def: "Consumer Goods & CPG (Non-Food)",
    rules: [
      [/cannabis|cbd|hemp/, "Cannabis & Hemp"],
      [/\bpets?\b|dog|cat food/, "Pet Industry"],
      [/food|beverage|snack|drink|coffee|\btea\b|wine|beer|spirits|brewery|nutrition|dairy|bakery/, "Food & Beverage CPG"],
      [/luxury|premium|jewelry|jewellery/, "Luxury & Premium Brands"],
      [/e ?commerce|d2c|dtc|direct to consumer|online store|shopify/, "E-Commerce & D2C"],
    ],
  },
  "Corporate Services": {
    def: "Professional Services",
    rules: [
      [/staffing|recruit|talent acquisition|executive search|headhunt|hiring/, "Staffing & Recruiting"],
      [/cleaning|janitorial|security services|facilit/, "Cleaning, Security & Facilities Services"],
      [/coworking|co working|flexible workspace|shared office/, "Coworking & Flexible Workspace"],
      [/print|signage|promotional products/, "Print, Signage & Promotional Products"],
      [/training|coaching|learning|leadership development/, "Corporate Learning & Training"],
      [/consult|advis|strategy|management services/, "Consulting & Advisory"],
    ],
  },
  Design: { def: "Architecture, Engineering & Design", rules: [[/agency|branding|brand design|creative/, "Advertising & Media Agencies"]] },
  Education: {
    def: "Education",
    rules: [
      [/k ?12|school district|elementary|middle school|high school|charter school/, "K-12 Schools & Districts"],
      [/university|college|higher ed/, "Higher Education"],
      [/childcare|child care|daycare|preschool|early education|early learning/, "Childcare & Early Education"],
      [/corporate training|employee training|workforce|leadership training|upskill|professional training|coaching/, "Corporate Learning & Training"],
      [/edtech|ed tech|platform|online|\bapp\b|software|e ?learning|saas/, "EdTech"],
    ],
  },
  "Energy & Mining": {
    def: null,
    rules: [
      [/\boil\b|\bgas\b|petroleum|drilling|midstream|upstream/, "Oil & Gas"],
      [/solar|wind|renewable|clean ?tech|battery|ev charging|electric vehicle|climate|carbon|hydrogen/, "Renewable Energy & Cleantech"],
      [/utilit|electric power|power generation|water/, "Utilities (Electric, Gas, Water)"],
      [/environment|waste|recycl/, "Environmental Services"],
      [/exxon|chevron|\bshell\b|\bbp\b|petro/, "Oil & Gas"],
      [/energy|power|fusion|charging|sun|efficiency|warmte|heat|\bh2/, "Renewable Energy & Cleantech"],
    ],
  },
  Entertainment: {
    def: "Media & Content",
    rules: [
      [/casino|gambling|betting|sportsbook/, "Gaming & Casinos"],
      [/video game|\bgames?\b|gaming|esports|interactive/, "Gaming & Interactive Entertainment"],
      [/theme park|amusement|attraction/, "Theme Parks & Attractions"],
      [/sport|event|live|concert|festival|venue/, "Sports, Events & Live Entertainment"],
      [/creator|influencer|social media/, "Creator Economy & Social"],
    ],
  },
  Finance: { def: "Accounting & Tax", rules: [] },
  "Financial Services": {
    def: null,
    rules: [
      [/\bbank|credit union/, "Banking & Credit Unions"],
      [/insurance|insurtech|health plan|underwrit/, "Insurance & Health Plans"],
      [/venture capital|private equity|\bvc\b|\bpe\b firm|investment firm|capital partners|family office/, "Private Equity & Venture Capital"],
      [/wealth|asset management|financial advis|investment advis|financial planning|retirement/, "Wealth Management & Advisory"],
      [/mortgage|lending|\bloans?\b|lender/, "Mortgage & Lending"],
      [/payment|payroll|card issuing|processing|banking as a service|fintech infrastructure/, "Payments & Fintech Infrastructure"],
      [/accounting|bookkeep|\btax\b|\bcpa\b/, "Accounting & Tax"],
      [/fintech|financial technology|neobank|\bapp\b|platform|software|crypto|blockchain/, "Fintech"],
      // Names alone: "Capinext", "Jax Equity", "Angel Invest", "Bippit", "AxeFi".
      [/building society/, "Banking & Credit Unions"],
      [/equity|invest|\bcapital|angel|ventures?\b/, "Private Equity & Venture Capital"],
      [/[a-z]fi\b|\bfin|finance|\bpay|card\b|money|wallet|bitcoin|\bcoin|\bcash|\bledger/, "Fintech"],
    ],
  },
  "Hardware & Networking": {
    def: "Hardware / IoT",
    rules: [
      [/semiconductor|\bchips?\b|electronic/, "Electronics & Semiconductor"],
      [/data center|colocation/, "Data Centers & Colocation"],
      [/telecom|wireless|5g|connectivity|fiber|broadband|network/, "Telecommunications & Connectivity"],
      [/industrial|automation|robotic/, "Industrial Automation & IoT"],
    ],
  },
  "Health Care": {
    def: "Health Care",
    rules: [
      [/pharma|biotech|therapeutic|drug|life science|biopharma|clinical trial/, "Pharma & Biotech"],
      [/medical device|diagnostic|medtech|med tech|imaging/, "Medical Devices & Diagnostics"],
      [/veterinar|animal health/, "Veterinary & Animal Health"],
      [/health insurance|health plan|payer/, "Insurance & Health Plans"],
      [/senior living|assisted living/, "Senior Living & Assisted Living"],
      [/home care|home health|aging/, "Home Care & Aging Services"],
      [/hospital|clinic|medical practice|health system|physician|dental|medical group|care center|urgent care/, "Healthcare Providers & Health Systems"],
    ],
  },
  Legal: { def: "Law Firms & Legal Departments", rules: [] },
  Manufacturing: {
    def: "Industrial Manufacturing",
    rules: [
      [/aerospace|defense|defence|aviation/, "Aerospace & Defense"],
      [/automotive|vehicle|auto parts/, "Automotive"],
      [/packag/, "Packaging"],
      [/semiconductor|electronic/, "Electronics & Semiconductor"],
      [/medical device/, "Medical Devices & Diagnostics"],
      [/automation|robotic|\biot\b/, "Industrial Automation & IoT"],
      [/precision|contract manufactur|machining|\bcnc\b/, "Precision & Contract Manufacturing"],
      [/distribut/, "Industrial Distribution"],
      [/building materials/, "Building Materials & Supply"],
      [/food|beverage/, "Food & Beverage CPG"],
    ],
  },
  "Media & Communications": {
    def: "Media & Content",
    rules: [
      [/agency|advertising|marketing services|public relations|\bpr\b|creative studio|branding|media buying/, "Advertising & Media Agencies"],
      [/telecom|wireless|connectivity|broadband/, "Telecommunications & Connectivity"],
      [/creator|influencer|social media/, "Creator Economy & Social"],
      [/publish|news|magazine|digital media|journalism|podcast|newsletter/, "Digital Media & Publishing"],
    ],
  },
  Nonprofit: { def: "Nonprofit & Associations", rules: [[/church|faith|religious|ministry|christian|jewish|muslim/, "Religious & Faith-Based"]] },
  "Public Administration": {
    def: "State & Local Government",
    rules: [
      [/government contractor|govcon|government services|federal contractor/, "Government Contractors"],
      [/federal|national|department of defense|armed forces/, "Federal Government"],
    ],
  },
  "Public Safety": { def: "Cleaning, Security & Facilities Services", rules: [[/police|fire department|city of|county of|government/, "State & Local Government"]] },
  "Real Estate": {
    def: null,
    rules: [
      [/self storage/, "Self-Storage"],
      [/coworking|flexible workspace/, "Coworking & Flexible Workspace"],
      [/vacation rental|short term rental|airbnb/, "Vacation Rentals & Short-Term Rental"],
      [/property management/, "Property Management"],
      [/mortgage/, "Mortgage & Lending"],
      [/commercial|office space|industrial real estate|\bcre\b|leasing non residential/, "Commercial Real Estate"],
      [/residential|homes?\b|apartment|realtor|brokerage|real estate agent|estate agents|houses|realty|home ?search|\bsale\b/, "Residential Real Estate"],
      [/office|workspace|\bwork\b|kontor|savills|property|properties|real estate/, "Commercial Real Estate"],
    ],
  },
  "Recreation & Travel": {
    def: "Travel & Tourism",
    rules: [
      [/hotel|resort|motel/, "Hotels & Resorts"],
      [/catering|food service/, "Catering & Institutional Food Service"],
      [/restaurant|dining|cafe|bistro|\bqsr\b/, "Restaurants"],
      [/vacation rental|short term rental/, "Vacation Rentals & Short-Term Rental"],
      [/theme park|amusement|attraction/, "Theme Parks & Attractions"],
      [/casino/, "Gaming & Casinos"],
      [/\bgym\b|fitness/, "Fitness & Wellness"],
      [/event|sport|festival|concert|venue/, "Sports, Events & Live Entertainment"],
    ],
  },
  Retail: {
    def: "Brick & Mortar Retail",
    rules: [
      [/marketplace/, "Marketplace"],
      [/wholesale/, "General & Specialty Wholesale"],
      [/dealership/, "Auto Dealerships"],
      [/luxury|jewelry/, "Luxury & Premium Brands"],
      [/\bpets?\b/, "Pet Industry"],
      [/e ?commerce|online|d2c|dtc|direct to consumer|shopify|mail order/, "E-Commerce & D2C"],
    ],
  },
  SaaS: { def: "SaaS", rules: [] },
  Software: {
    def: "SaaS",
    rules: [
      [/cyber ?security|security software|threat|identity management/, "Cybersecurity"],
      [/developer|\bapis?\b|devops|\bsdk\b|open source|engineering teams/, "Developer Tools"],
      [/artificial intelligence|\bai\b|machine learning|deep tech|computer vision|\bllm/, "Deep Tech / AI"],
      [/analytics|business intelligence|data platform|data infrastructure/, "Data & Analytics"],
      [/small business|\bsmbs?\b|small and medium|local business|freelancer|solopreneur/, "SMB Software"],
      [/enterprise|\berp\b|fortune 500|large organi[sz]ations/, "Enterprise Software"],
      [/marketplace/, "Marketplace"],
      [/fintech|payments/, "Fintech"],
      [/edtech/, "EdTech"],
    ],
  },
  "Software & IT Services": {
    def: "IT Services",
    rules: [
      [/cyber ?security|computer and network security|security operations/, "Cybersecurity"],
      [/data center|colocation|hosting/, "Data Centers & Colocation"],
      [/telecom|connectivity|internet service provider|\bisp\b/, "Telecommunications & Connectivity"],
      [/managed services|\bmsp\b|it consulting|it services|systems integrat|outsourc|it support/, "IT Services"],
      [/artificial intelligence|machine learning|\bai\b/, "Deep Tech / AI"],
      [/analytics|data infrastructure|business intelligence/, "Data & Analytics"],
      [/saas|software as a service|platform|software development|\bsoftware\b|\bapps?\b/, "SaaS"],
    ],
  },
  "Transportation & Logistics": {
    def: "Freight & Trucking",
    rules: [
      [/airline/, "Airlines & Aviation Services"],
      [/maritime|ocean|\bport\b|shipping line|aviation|air cargo/, "Maritime & Aviation Logistics"],
      [/warehous|fulfillment|\b3pl\b/, "Warehousing & Fulfillment"],
      [/fleet|vehicle management/, "Fleet & Vehicle Management"],
      [/food distribution/, "Food Distribution & Supply"],
      [/supply chain|procurement/, "Procurement & Supply Chain Leaders"],
    ],
  },
  "Web Development Service": { def: "IT Services", rules: [[/agency|marketing|advertising|branding/, "Advertising & Media Agencies"]] },
  "Wellness & Fitness": { def: "Fitness & Wellness", rules: [[/salon|\bspa\b|beauty|nail|barber/, "Salons, Spas & Beauty Services"]] },
};
/** Every family's default, for a report (earlier tag -> today's value when nothing else is known). */
export const OLD_INDUSTRY_DEFAULTS: Record<string, string | null> = Object.fromEntries(Object.entries(FAMILIES).map(([k, f]) => [k, f.def]));

/** Names other sources use (LinkedIn, Clay, Crunchbase), as a value on today's list or "@" and an earlier tag (a family). */
const SOURCE_NAMES: Record<string, string[]> = {
  "@Agriculture": ["Farming", "Farming, Ranching, Forestry", "Ranching", "Fisheries", "Forestry", "Agriculture, Construction, Mining Machinery Manufacturing", "Food Production"],
  "AgTech & Food Innovation": ["AgTech", "Ag Tech", "Food Tech", "FoodTech"],
  "@Arts": ["Fine Art", "Museums, Historical Sites, and Zoos", "Museums and Institutions", "Performing Arts", "Artists and Writers", "Arts and Crafts", "Photography", "Arts"],
  "@Construction": ["Construction", "Building Construction", "Civil Engineering", "Residential Building Construction", "Nonresidential Building Construction"],
  "Specialty Trades & Subcontractors": ["Specialty Trade Contractors"],
  "Building Materials & Supply": ["Building Materials", "Wholesale Building Materials"],
  "@Consumer Goods": [
    "Consumer Goods", "Consumer Services", "Personal Care Product Manufacturing", "Cosmetics", "Apparel & Fashion", "Apparel and Fashion", "Furniture",
    "Furniture and Home Furnishings Manufacturing", "Sporting Goods", "Sporting Goods Manufacturing", "Consumer Electronics", "Household Appliance Manufacturing", "Tobacco",
    "Consumer Products", "CPG", "Beauty",
  ],
  "Food & Beverage CPG": ["Food and Beverage Services", "Food & Beverages", "Food and Beverage Manufacturing", "Beverage Manufacturing", "Wine & Spirits", "Dairy", "Food and Beverage"],
  "Luxury & Premium Brands": ["Luxury Goods & Jewelry"],
  "Pet Industry": ["Pet Products", "Pet Services"],
  "Consulting & Advisory": ["Business Consulting and Services", "Management Consulting", "Strategic Management Services", "Consulting"],
  "Staffing & Recruiting": ["Staffing and Recruiting", "Executive Search", "Human Resources Services", "Human Resources", "Recruiting"],
  "Professional Services": ["Professional Services", "Outsourcing and Offshoring Consulting", "Outsourcing/Offshoring", "Business Services", "Administrative and Support Services", "Translation and Localization", "Market Research"],
  "Corporate Learning & Training": ["Professional Training and Coaching", "Training"],
  "Cleaning, Security & Facilities Services": ["Facilities Services", "Security and Investigations", "Security Guards and Patrol Services", "Janitorial Services"],
  "@Corporate Services": ["Corporate Services", "Events Services", "Business Supplies and Equipment", "Program Development", "Think Tanks"],
  "Architecture, Engineering & Design": ["Design", "Design Services", "Graphic Design", "Architecture and Planning", "Architecture & Planning", "Interior Design", "Industrial Design", "Engineering Services"],
  "@Education": ["Education", "Education Administration Programs", "Education Management", "Training"],
  EdTech: ["E-Learning Providers", "E-Learning", "Ed Tech"],
  "Higher Education": ["Higher Ed", "Universities", "Colleges"],
  "K-12 Schools & Districts": ["Primary and Secondary Education", "K-12", "K12"],
  "Oil & Gas": ["Oil and Gas", "Oil & Energy", "Oil, Gas, and Mining", "Oil and Gas Extraction"],
  "Utilities (Electric, Gas, Water)": ["Utilities", "Electric Power Generation", "Electric Power Transmission, Control, and Distribution", "Water Supply and Irrigation Systems"],
  "Renewable Energy & Cleantech": ["Renewables & Environment", "Renewable Energy", "Renewable Energy Semiconductor Manufacturing", "Solar", "Solar Electric Power Generation", "Clean Energy", "CleanTech", "Energy Storage"],
  "Climate / Clean Tech": ["Climate Tech", "Climate", "Sustainability", "Carbon Capture"],
  "Environmental Services": ["Environmental Services", "Waste Management", "Recycling", "Water Purification"],
  "@Energy & Mining": ["Energy & Mining", "Mining", "Mining & Metals", "Energy"],
  "@Entertainment": ["Entertainment", "Entertainment Providers", "Music", "Musicians", "Movies, Videos, and Sound", "Motion Pictures and Film", "Animation", "Animation and Post-production", "Media Production"],
  "Gaming & Interactive Entertainment": ["Computer Games", "Gaming", "Video Games", "Mobile Gaming Apps", "Esports"],
  "Gaming & Casinos": ["Gambling Facilities and Casinos", "Casinos", "Gambling"],
  "Sports, Events & Live Entertainment": ["Spectator Sports", "Sports", "Events", "Live Events", "Performing Arts and Spectator Sports"],
  "Accounting & Tax": ["Finance", "Accounting", "Bookkeeping", "Tax", "Accounting Services"],
  "@Financial Services": ["Financial Services", "Financial", "Capital Markets", "Investment Management", "Funds and Trusts", "Credit Intermediation"],
  "Banking & Credit Unions": ["Banking", "Credit Unions", "Retail Banking"],
  "Private Equity & Venture Capital": ["Venture Capital and Private Equity Principals", "Venture Capital & Private Equity", "Venture Capital", "Private Equity", "Investment Banking"],
  "Wealth Management & Advisory": ["Wealth Management", "Financial Advisory"],
  "Insurance & Health Plans": ["Insurance", "Insurance and Employee Benefit Funds", "InsurTech", "Insurance Carriers", "Insurance Agencies and Brokerages"],
  "Mortgage & Lending": ["Lending", "Mortgage", "Loan Brokers"],
  "Payments & Fintech Infrastructure": ["Payments", "Payment Processing"],
  Fintech: ["FinTech", "Crypto", "Cryptocurrency", "Blockchain", "Web3"],
  "@Hardware & Networking": ["Hardware & Networking", "Computer Hardware", "Computer Hardware Manufacturing", "Hardware", "Robotics"],
  "Hardware / IoT": ["IoT", "Internet of Things", "Consumer Electronics Manufacturing"],
  "Telecommunications & Connectivity": ["Computer Networking", "Computer Networking Products", "Telecommunications Equipment", "Wireless Services", "Telecommunications", "Telecommunications Carriers", "Media and Telecommunications"],
  "Electronics & Semiconductor": ["Semiconductors", "Semiconductor Manufacturing", "Electronics", "Appliances, Electrical, and Electronics Manufacturing"],
  "@Health Care": ["Health Care", "Healthcare", "Hospital & Health Care", "Hospitals and Health Care", "HealthTech", "Health Tech", "Digital Health", "Medical"],
  "Healthcare Providers & Health Systems": ["Medical Practices", "Medical Practice", "Hospitals", "Mental Health Care", "Dentists", "Physicians", "Outpatient Care Centers"],
  "Pharma & Biotech": ["Pharmaceutical Manufacturing", "Pharmaceuticals", "Biotechnology", "Biotechnology Research", "Life Sciences", "Therapeutics", "Bioinformatics"],
  "Medical Devices & Diagnostics": ["Medical Devices", "Medical Equipment Manufacturing", "Diagnostics", "MedTech"],
  "Veterinary & Animal Health": ["Veterinary Services", "Veterinary", "Animal Health"],
  "Home Care & Aging Services": ["Home Health Care Services", "Elder Care"],
  "Senior Living & Assisted Living": ["Nursing Homes and Residential Care Facilities", "Assisted Living"],
  "Law Firms & Legal Departments": ["Legal", "Law Practice", "Legal Services", "Alternative Dispute Resolution", "Law Firm"],
  "@Legal": ["LegalTech", "Legal Tech"],
  "@Manufacturing": ["Manufacturing", "Industrial", "Machinery Manufacturing", "Industrial Machinery Manufacturing", "Chemical Manufacturing", "Chemicals", "Plastics Manufacturing", "Textile Manufacturing", "Mechanical or Industrial Engineering", "Advanced Materials", "Nanotechnology"],
  Automotive: ["Motor Vehicle Manufacturing", "Automotive", "Motor Vehicle Parts Manufacturing"],
  "Aerospace & Defense": ["Aviation and Aerospace Component Manufacturing", "Aviation & Aerospace", "Defense and Space Manufacturing", "Defense & Space", "Space Research and Technology"],
  Packaging: ["Packaging and Containers Manufacturing", "Packaging and Containers"],
  "Industrial Automation & IoT": ["Industrial Automation", "Automation Machinery Manufacturing"],
  "Industrial Distribution": ["Wholesale Machinery", "Industrial Machinery Equipment Wholesale"],
  "@Media & Communications": ["Media & Communications", "Media", "Online Media", "Broadcast Media Production and Distribution", "Writing and Editing", "Content"],
  "Advertising & Media Agencies": ["Advertising Services", "Marketing and Advertising", "Marketing & Advertising", "Marketing Services", "Public Relations and Communications Services", "Public Relations", "AdTech", "Ad Tech", "Digital Marketing"],
  "Digital Media & Publishing": ["Online Audio and Video Media", "Newspaper Publishing", "Book and Periodical Publishing", "Publishing", "Internet Publishing", "Journalism", "Podcasts"],
  "Creator Economy & Social": ["Social Media", "Creator Economy", "Social Networking Platforms"],
  "Nonprofit & Associations": ["Nonprofit", "Non-profit Organizations", "Non-profit Organization Management", "Nonprofit Organization Management", "Civic and Social Organizations", "Philanthropic Fundraising Services", "Fundraising", "Philanthropy", "Professional Organizations"],
  "Religious & Faith-Based": ["Religious Institutions"],
  "@Public Administration": ["Public Administration", "Government Administration", "Public Policy", "Public Policy Offices", "Legislative Offices", "International Affairs", "Government", "GovTech"],
  "Government Contractors": ["Government Relations Services"],
  "Federal Government": ["Armed Forces"],
  "@Public Safety": ["Public Safety", "Law Enforcement", "Fire Protection", "Emergency and Relief Services"],
  "@Real Estate": ["Real Estate", "Real Estate Agents and Brokers", "PropTech"],
  "Commercial Real Estate": ["Leasing Non-residential Real Estate", "Commercial Real Estate"],
  "Residential Real Estate": ["Leasing Residential Real Estate"],
  "Property Management": ["Property Management"],
  "Equipment Rental & Leasing": ["Real Estate and Equipment Rental Services", "Equipment Rental Services"],
  "@Recreation & Travel": ["Recreation & Travel", "Leisure, Travel & Tourism", "Recreational Facilities", "Hospitality"],
  "Travel & Tourism": ["Travel Arrangements", "Travel", "Tourism"],
  "Hotels & Resorts": ["Hotels and Motels", "Hotels"],
  Restaurants: ["Restaurants", "Food & Restaurants", "Food Service"],
  "Airlines & Aviation Services": ["Airlines and Aviation", "Airlines/Aviation"],
  "@Retail": ["Retail", "Retail Apparel and Fashion", "Retail Groceries", "Retail Office Equipment", "Shopping", "Commerce and Shopping"],
  "E-Commerce & D2C": ["Online and Mail Order Retail", "Ecommerce", "Direct to Consumer", "D2C"],
  "General & Specialty Wholesale": ["Wholesale", "Wholesale Trade"],
  SaaS: ["B2B SaaS", "Software as a Service", "Software-as-a-Service", "Software as a Service (SaaS)", "Subscription Service"],
  "@Software": ["Software", "Software Development", "Computer Software", "Mobile Apps", "Apps", "Productivity Tools", "Android", "iOS"],
  "Enterprise Software": ["Enterprise Software", "Enterprise Applications"],
  "Developer Tools": ["Developer Tools", "Developer APIs", "Developer Platform", "Open Source"],
  "Deep Tech / AI": ["Artificial Intelligence", "Artificial Intelligence (AI)", "Machine Learning", "Generative AI", "Deep Tech", "Quantum Computing", "Computer Vision"],
  "Data & Analytics": ["Data and Analytics", "Data Infrastructure and Analytics", "Analytics", "Big Data", "Business Intelligence", "Data Integration", "Data Governance"],
  Cybersecurity: ["Computer and Network Security", "Computer & Network Security", "Cyber Security", "Cybersecurity", "Network Security", "Data Security Software Products", "Privacy and Security", "Identity Management", "Fraud Detection"],
  "IT Services": ["IT Services and IT Consulting", "Information Technology & Services", "Information Technology and Services", "IT Services", "IT System Custom Software Development", "IT System Operations and Maintenance", "Managed Services", "Information Technology", "Quality Assurance"],
  "Data Centers & Colocation": ["Data Centers", "Hosting", "Data Center", "Colocation", "Domain Registrar", "Cloud Computing"],
  "Research, Data & Information Services": ["Information Services", "IT System Data Services", "Research Services", "Research"],
  "@Software & IT Services": ["Software & IT Services", "Technology, Information and Internet", "Technology, Information and Media", "Internet"],
  "@Transportation & Logistics": ["Transportation & Logistics", "Transportation, Logistics, Supply Chain and Storage", "Transportation", "Logistics"],
  "Freight & Trucking": ["Freight and Package Transportation", "Truck Transportation", "Package/Freight Delivery", "Rail Transportation", "Trucking"],
  "Warehousing & Fulfillment": ["Warehousing and Storage", "Warehousing", "Fulfillment"],
  "Maritime & Aviation Logistics": ["Maritime Transportation", "Shipping", "Maritime"],
  "Procurement & Supply Chain Leaders": ["Logistics and Supply Chain", "Supply Chain", "Supply Chain Management", "Procurement"],
  "@Web Development Service": ["Web Development Service", "Web Development", "Web Design", "Website Development", "Web Design and Development"],
  "Fitness & Wellness": ["Wellness & Fitness", "Wellness and Fitness Services", "Health, Wellness & Fitness", "Health, Wellness and Fitness", "Fitness", "Wellness", "Nutrition", "Fitness and Wellness"],
  "Salons, Spas & Beauty Services": ["Beauty Salons", "Spas", "Personal Care Services"],
  "Self-Storage": ["Self Storage"],
  "Childcare & Early Education": ["Child Day Care Services", "Childcare"],
  "Cannabis & Hemp": ["Cannabis"],
  Marketplace: ["Marketplace", "Marketplaces", "Online Marketplace"],
  "Home Services": ["Home Services", "Home Improvement"],
  "Funeral Homes & Cemeteries": ["Death Care Services", "Funeral Services"],
  "Print, Signage & Promotional Products": ["Printing Services", "Printing", "Signage"],
  "Pharma & Biotech x": ["Drug Discovery", "Genetics", "Biopharma"],
  "Fleet & Vehicle Management": ["Fleet Management"],
  "Pet Industry x": ["Pet"],
  "SaaS x": ["CRM", "Sales Enablement", "Lead Generation", "Marketing Automation", "Collaboration", "Project Management", "Human Resources Software"],
  "Deep Tech / AI x": ["MLOps", "Natural Language Processing", "Intelligent Systems", "Robotics Process Automation", "Predictive Analytics"],
  "Hardware / IoT x": ["Wearables", "Sensor", "Sensors", "3D Printing", "Drones"],
  "Payments & Fintech Infrastructure x": ["Point of Sale"],
  "Media & Content": ["Video Streaming", "Video", "Content Creators"],
  "Utilities (Electric, Gas, Water) x": ["Nuclear"],
  "Cleaning, Security & Facilities Services x": ["Facility Management"],
  "Environmental Services x": ["Environmental Engineering"],
  "Maritime & Aviation Logistics x": ["Marine Technology"],
  "Automotive x": ["Autonomous Vehicles", "Electric Vehicle", "Electric Vehicles"],
  "Food & Beverage CPG x": ["Alternative Protein"],
  "Creator Economy & Social x": ["Dating", "Social Network"],
};

/** Keywords for a name nothing above has: the first that matches names a family (an earlier tag) or a value. */
const KEYWORDS: [RegExp, string][] = [
  [/\bsaas\b|software as a service/, "SaaS"],
  [/web (design|development)/, "@Web Development Service"],
  [/health wellness|fitness|wellness/, "@Wellness & Fitness"],
  [/hospital|health ?care|medical|pharma|biotech|life science|mental health|dental|veterinary|clinical/, "@Health Care"],
  [/accounting|bookkeeping/, "Accounting & Tax"],
  [/bank|financial|insurance|capital market|investment|venture capital|private equity|credit|fintech|funds|payments|lending|wealth/, "@Financial Services"],
  [/semiconductor|electronics/, "Electronics & Semiconductor"],
  [/telecom|networking|wireless/, "Telecommunications & Connectivity"],
  [/hardware|appliances|iot/, "@Hardware & Networking"],
  [/security/, "Cybersecurity"],
  [/software|\bapps?\b|platform/, "@Software"],
  [/artificial intelligence|machine learning|\bai\b/, "Deep Tech / AI"],
  [/data|analytics/, "Data & Analytics"],
  [/it services|information technology|technology information|internet|cloud/, "@Software & IT Services"],
  [/marketplace/, "Marketplace"],
  [/e ?commerce|online and mail order/, "E-Commerce & D2C"],
  [/retail|wholesale|shopping/, "@Retail"],
  [/consumer|food|beverage|cosmetic|personal care|apparel|luxury|furniture|sporting goods|tobacco|wine|fashion/, "@Consumer Goods"],
  [/construction|building|civil engineering|contractors/, "@Construction"],
  [/real estate|leasing|property/, "@Real Estate"],
  [/manufactur|machinery|automotive|aviation|aerospace|defense|chemical|plastics|packaging|industrial|mechanical|electrical equipment|materials/, "@Manufacturing"],
  [/transport|logistics|freight|shipping|truck|warehous|maritime|airlines|railroad|delivery|supply chain/, "@Transportation & Logistics"],
  [/education|e learning|higher ed|school|training|university|tutoring/, "@Education"],
  [/advertising|marketing|public relations/, "Advertising & Media Agencies"],
  [/media|publishing|broadcast|newspaper|audio|writing|journalism|content/, "@Media & Communications"],
  [/entertainment|games|gaming|music|movies|film|animation|sports|spectator|virtual worlds/, "@Entertainment"],
  [/non ?profit|civic|philanthrop|fundraising|religious|charity/, "@Nonprofit"],
  [/\blaw\b|legal|compliance/, "Law Firms & Legal Departments"],
  [/\boil\b|\bgas\b|mining|energy|utilities|renewable|solar|electric power|carbon|climate|sustainab/, "@Energy & Mining"],
  [/hospitality|travel|leisure|hotel|recreation|restaurants|events|tourism/, "@Recreation & Travel"],
  [/staffing|recruiting/, "Staffing & Recruiting"],
  [/consulting|advisory/, "Consulting & Advisory"],
  [/human resources|outsourc|professional services|facilities|coaching/, "@Corporate Services"],
  [/design|architecture/, "@Design"],
  [/farming|agricultur|ranching|fisheries|forestry/, "@Agriculture"],
  [/government|public policy|legislative|armed forces/, "@Public Administration"],
  [/public safety|law enforcement|fire protection/, "@Public Safety"],
  [/\barts?\b|museum|performing/, "@Arts"],
];

/** Exact names (as keys) -> a value or "@family". Today's names map to themselves. Built on first use (lib/tableFields.ts imports this file). */
let industryMap: Map<string, string> | null = null;
export function industryTable(): Map<string, string> {
  if (industryMap) return industryMap;
  const m = new Map<string, string>();
  for (const tag of RN_INDUSTRIES) m.set(key(tag), tag);
  for (const [entry, names] of Object.entries(SOURCE_NAMES)) {
    // "Tag x": more names for a tag listed above (an object can't hold a key twice).
    const target = entry.replace(/ x$/, "");
    const tag = target.startsWith("@") ? null : target;
    if (tag && !RN_INDUSTRIES.includes(tag)) throw new Error(`industryMap: ${tag} is not in RN_INDUSTRIES`);
    if (!tag && !FAMILIES[target.slice(1)]) throw new Error(`industryMap: no family ${target}`);
    for (const n of names) if (!m.has(key(n))) m.set(key(n), target);
  }
  for (const f of Object.values(FAMILIES)) for (const [, v] of f.rules) if (!RN_INDUSTRIES.includes(v)) throw new Error(`industryMap: ${v} is not in RN_INDUSTRIES`);
  for (const f of Object.values(FAMILIES)) if (f.def && !RN_INDUSTRIES.includes(f.def)) throw new Error(`industryMap: ${f.def} is not in RN_INDUSTRIES`);
  industryMap = m;
  return m;
}

/** A target ("Fintech" or "@Financial Services") as a value, the family read through `text`. */
function resolve(target: string, text: string): string | null {
  if (!target.startsWith("@")) return target;
  const fam = FAMILIES[target.slice(1)];
  if (!fam) return null;
  for (const [re, tag] of fam.rules) if (re.test(text)) return tag;
  return fam.def;
}

/**
 * The generic tech labels LinkedIn and others give almost any tech company ("IT Services and IT
 * Consulting", "Technology, Information and Internet", "Internet"), and the earlier tag the seed
 * reads them into. The label's own words say nothing about what the company does, so only the
 * company's words (its name and About) pick the value (genericTech).
 */
const GENERIC_TECH = new Set(
  [
    "IT Services and IT Consulting", "Information Technology & Services", "Information Technology and Services", "Information Technology",
    "Technology, Information and Internet", "Internet", "Software & IT Services",
  ].map(key),
);
/** The company runs or resells other companies' IT: an MSP, IT consulting, a systems integrator, outsourcing. */
const IT_SERVICE_WORDS =
  /managed (it )?services?|managed service provider|\bmsps?\b|\bit solutions?\b|managed it|technology solutions provider|network(ing)? services|cloud (consulting|services provider|migration)|\bconsultancy\b|\bit consult|it consulting|\bit services\b|\bit support\b|systems? integrat|\boutsourc|help ?desk services|staff augmentation|software (development|engineering) (agency|agencies|company|companies|firm|firms|services|shop|studio|partner|team for hire)|custom software|(app|web|software) development (agency|agencies|services|studio|shop)|\bdev shop|development agency|digital agency|nearshore|offshore/;
/** The company sells its own software. */
const SOFTWARE_WORDS = /\bsoftware\b|\bsaas\b|software as a service|\bplatform\b|\bapps?\b|cloud based|cloud-based/;
/**
 * Vertical software in its own words, with no word "software" in them (owner, Dec 16, 2026: an About like "used in over
 * 6,000 properties for efficient management, communication and an elevated resident experience" kept IT Services).
 * Read only under a generic tech label: the label already says the company is in tech, so a product used across a
 * vertical's sites, a platform or app for someone, a portal for residents or patients, or "<vertical> management" says
 * it sells its own software. Matched on key()'s lowercase words (digits kept, punctuation gone).
 */
const VERTICAL_SITES =
  "propert(?:y|ies)|buildings?|apartments?|condos?|hoas?|communit(?:y|ies)|associations?|units|doors|homes|residences|clinics?|practices?|hospitals?|health systems?|pharmacies|labs?|schools?|districts?|campus(?:es)?|universit(?:y|ies)|colleges?|restaurants?|venues?|stores?|retailers?|merchants?|dealerships?|hotels?|resorts?|gyms?|studios?|salons?|spas?|fleets?|vehicles|warehouses?|facilit(?:y|ies)|churches|congregations|nonprofits?|law firms?|firms|agencies|brands|locations|sites|offices|teams|businesses|companies|organi[sz]ations|customers|users";
const VERTICAL_WORDS = new RegExp(
  [
    // "used in over 6,000 properties", "trusted by 2,500+ clinics", "powers 10 000 restaurants", "in use at 300 schools"
    `\\b(?:used|trusted|relied on|chosen|loved|in use|deployed|installed)\\s+(?:by|in|at|across|on)\\s+(?:over\\s+|more than\\s+|nearly\\s+|almost\\s+|about\\s+|some\\s+)?\\d[\\d ]*k?\\s+(?:[a-z]+\\s+){0,2}(?:${VERTICAL_SITES})\\b`,
    `\\b(?:powers|powering|serves|serving|supports|supporting|helps|helping|manages|managing)\\s+(?:over\\s+|more than\\s+|nearly\\s+)?\\d[\\d ]*k?\\s+(?:[a-z]+\\s+){0,2}(?:${VERTICAL_SITES})\\b`,
    // "a platform for property managers", "the app for clinics", "an all in one solution for restaurants"
    "\\b(?:platform|app|application|portal|suite)s?\\s+(?:for|that helps|built for|designed for|made for)\\b",
    "\\ball in one\\b",
    // "resident portal", "tenant app", "patient engagement", "student information", "guest experience"
    "\\b(?:resident|tenant|patient|student|parent|member|guest|owner|homeowner|employee|driver|donor|renter)s?\\s+(?:portal|app|apps|experience|engagement|communication|communications|self service|information system|scheduling|check in|payments)\\b|\\bclient portal\\b",
    // "property management", "practice management", "fleet management": a product category under a tech label
    "\\b(?:property|practice|fleet|facility|facilities|building|community|association|hoa|condo|inventory|restaurant|school|church|clinic|hotel|construction|project|case|matter|learning|asset|maintenance|work order|event|venue|membership|donor|volunteer|warehouse|order|field service|dealer|salon|studio|gym)\\s+management\\b",
    // A product's own words: a login, a dashboard, integrations, an API, a mobile or web app, online booking.
    "\\b(?:mobile app|web app|web based|dashboard|integrates with|online booking|online ordering|free trial|book a demo|request a demo|sign up free)\\b",
  ].join("|"),
);
/** Industries that are themselves tech or IT: Sells to one of these says nothing about a vertical. */
const TECH_VALUES = new Set(["SaaS", "SMB Software", "Enterprise Software", "Developer Tools", "Cybersecurity", "Deep Tech / AI", "Data & Analytics", "IT Services", "Telecommunications & Connectivity", "Data Centers & Colocation", "Hardware / IoT", "Marketplace"]);
/** What else is on file that says what the company does, beside its name and About. */
export interface IndustrySignals {
  /** Sells to (lib/tableFields.ts), "; " between values. */
  sellsTo?: string | null;
  /** The industry its LinkedIn page lists, when on file. */
  linkedinIndustry?: string | null;
  /** Its website's own title and description, when on file. */
  siteText?: string | null;
}
/** Sells to names a vertical (one industry that is not itself tech). */
const sellsVertical = (sellsTo: string | null | undefined) =>
  String(sellsTo ?? "")
    .split(/;\s*/)
    .map((x) => x.trim())
    .some((x) => x && RN_INDUSTRIES.includes(x) && !TECH_VALUES.has(x));
/** Whether a generic tech label's company reads as a software company by its own words (and not as IT services). */
export function readsAsSoftware(context: string, sig: IndustrySignals = {}): boolean {
  const w = key(`${context} ${sig.siteText ?? ""}`);
  if (IT_SERVICE_WORDS.test(w)) return false;
  if (w && (SOFTWARE_WORDS.test(w) || VERTICAL_WORDS.test(w))) return true;
  if (sellsVertical(sig.sellsTo)) return true;
  const li = sig.linkedinIndustry ? industryBase(sig.linkedinIndustry, "", false) : null;
  return !!li && SOFTWARE_VALUES.has(li);
}
/**
 * A generic tech label read through the company's own words alone, or undefined when the company
 * has no words (the caller keeps today's result). Security, hosting and telecom keep their values;
 * IT services words give IT Services; software words give SaaS, or a closer software value the
 * Software family names (SMB Software, Enterprise Software, Fintech, Developer Tools and others).
 */
function genericTech(target: string, context: string, sig: IndustrySignals = {}): string | null | undefined {
  const w = key(`${context} ${sig.siteText ?? ""}`);
  const li = sig.linkedinIndustry ? industryBase(sig.linkedinIndustry, "", false) : null;
  if (!w && !sellsVertical(sig.sellsTo) && !li) return undefined;
  const fam = FAMILIES["Software & IT Services"];
  // Cybersecurity, data centers and telecom first, as the family reads them.
  for (const [re, tag] of fam.rules.slice(0, 3)) if (re.test(w)) return tag;
  if (IT_SERVICE_WORDS.test(w)) return "IT Services";
  if (SOFTWARE_WORDS.test(w) || VERTICAL_WORDS.test(w)) return resolve("@Software", w);
  // The LinkedIn page's own industry, when it names software ("Software Development"), or a closer tech value.
  if (li && li !== "IT Services" && (SOFTWARE_VALUES.has(li) || TECH_VALUES.has(li))) return li;
  // A tech company that sells to one vertical (Sells to: Property Management) sells it software.
  if (sellsVertical(sig.sellsTo)) return resolve("@Software", w);
  return w ? resolve(target, w) : undefined;
}

/** Values that already say the company sells software: a self-description never moves one of these. */
const SOFTWARE_VALUES = new Set(["SaaS", "SMB Software", "Enterprise Software", "Cybersecurity", "Developer Tools", "Deep Tech / AI", "Data & Analytics", "Marketplace", "Fintech", "EdTech", "Payments & Fintech Infrastructure", "AgTech & Food Innovation"]);
/**
 * Whether the company's own words call it software made for an industry: "property management
 * software", "HOA software", "software for dental practices", "a restaurant POS platform"
 * (lib/about/synonyms.ts selfDescribed), and not an agency that builds software for others.
 */
export function selfSoftware(context: string): boolean {
  const w = key(context);
  return !!w && !IT_SERVICE_WORDS.test(w) && selfDescribed(String(context ?? "")).length > 0;
}
/**
 * What the company calls itself in its first sentence, when that is one of two plain things (fact check, Dec 2026: a web
 * agency filed as SaaS, employee software filed under Professional Services). Read only from "<name> is a ..." or the text's
 * own first words, up to the thing it is: a company that sells software to agencies, or an agency that uses software, says
 * the other word later and is left alone.
 */
const AGENCY_VALUE = "Advertising & Media Agencies";
/** Services values a software company is filed under by a source's label. A vertical (a school, a clinic, a bank) is never moved on these words. */
const LOOSE_VALUES = new Set(["Professional Services", "Consulting & Advisory", "Corporate Learning & Training", "Media & Content", "IT Services"]);
export function callsItself(context: string): "agency" | "software" | null {
  const text = String(context ?? "").replace(/\s+/g, " ").toLowerCase();
  // A name with a stop in it ("Harbor Pine Inc.") is not the first sentence.
  const end = /[.!?](?:\s|$)/.exec(text.slice(25));
  const first = end ? text.slice(0, 25 + end.index) : text;
  const m = /(?:\bis (?:an?|the)\b|\bwe(?:'re| are) an?\b|^(?:an?\b)?)\s*((?:[a-z0-9&'/,.-]+ ){0,7}?)(agency|(?:software|saas)(?: platform| company| provider| suite| solution| tool)?)(?= (?:for|that|which|to|in|based|serving|helping|built|designed|used|focused|specializing|headquartered|with)\b|[,;:]|$)/.exec(first);
  if (!m) return null;
  const before = m[1];
  if (/\b(?:for|by|to|with|of|from|and|that|which)\b/.test(before)) return null;
  if (m[2] === "agency") return /\b(?:web|website|digital|marketing|creative|design|branding|brand|advertising|seo|media|pr|public relations|social media)\b/.test(before) && !/\b(?:software|saas|app|staffing|recruit\w*|talent|travel|insurance|real estate)\b/.test(before) ? "agency" : null;
  return /\b(?:consult\w*|custom|bespoke|development|outsourc\w*|training|agency|reseller|services?)\b/.test(before) ? null : "software";
}

/**
 * What the company's own words make of an industry already on file, or null when they change
 * nothing. IT Services (the value every generic tech label gave) is read again through the words
 * alone (genericTech); any other value that is not software moves to SaaS, or a closer software
 * value, when the words say "<industry> software". Used for an About read from the website
 * (lib/table.ts saveAbout) and the owner's accuracy report.
 */
export function refineIndustry(current: string | null | undefined, context: string, sig: IndustrySignals = {}): string | null {
  const w = key(context);
  const own = current ? callsItself(context) : null;
  if (own === "agency" && (SOFTWARE_VALUES.has(current!) || current === "Media & Content" || current === "IT Services")) return AGENCY_VALUE;
  if (own === "software" && LOOSE_VALUES.has(current!)) return resolve("@Software", w);
  if (current === "IT Services" || (current && GENERIC_TECH.has(key(current)))) {
    const g = genericTech("IT Services", context, sig);
    return g && g !== current ? g : null;
  }
  if (!w) return null;
  if (current && SOFTWARE_VALUES.has(current)) return null;
  if (!selfSoftware(context)) return null;
  const v = resolve("@Software", w);
  return v && v !== current ? v : null;
}

/* ---------- the label against the company's own words (RN_SITE_FACTS=1) ---------- */

/** A studio that makes websites for others, not a tool that makes them. */
const MAKES_SITES = /\b(?:builds?|designs?|develops?|creates?|crafts?|makes?)\s+(?:and\s+[a-z]+\s+)?(?:custom|bespoke|tailored|handcrafted|hand crafted)\s+(?:[a-z]+\s+){0,2}(?:websites?|web sites?|web apps?)\b|\bweb design (?:agency|studio|company|firm)\b/;
const SITE_TOOL = /\b(?:builder|drag and drop|no code|low code|templates?|themes?|in minutes|platform|saas|yourself)\b/;
/** It runs the funds itself ("We manage funds"), in venture or private equity. */
const RUNS_FUNDS = /\bwe (?:manage|run|invest through) (?:[a-z]+ ){0,3}funds?\b/;
const VENTURE = /\b(?:venture|private equity|growth equity|buyouts?)\b/;
/** A product with intelligence built in, in the company's own words. */
const AI_MADE = /\bai (?:powered|driven|native|enabled|based|first)\b|\bpowered by (?:ai|artificial intelligence)\b/;
/** A team sent into other companies. */
const SENDS_PEOPLE = /\b(?:team|group|collective|network|bench) of (?:[a-z]+ ){0,3}(?:operators|executives|consultants|advisors|experts|specialists)\b (?:that|who|which|to) (?:[a-z]+ ){0,2}(?:into|inside|alongside|with|for) (?:[a-z]+ ){0,3}(?:companies|businesses|startups|teams|brands|founders|clients)\b/;
const MEDIA_WORDS = /\b(?:media|content|publish\w*|news\w*|podcasts?|video|film|music|audio|studio|creators?|magazine|broadcast\w*|stories|storytelling|writers?|entertainment)\b/;
/** Care given to people, two of these words at least; and words that make it something sold to those who give it. */
const CARE_WORDS = /\b(?:medicines?|medications?|infusions?|patients?|therap(?:y|ies)|treatments?|prescriptions?|physicians?|doctors?|nurses?|clinical|healthcare|health care|primary care|specialty care|specialty pharmacy)\b/g;
const GIVES = /\b(?:makes?|provides?|delivers?|offers?|brings?|gives?|treats?)\b/;
const TO_CARERS = /\b(?:for|helps?|to|by|with) (?:[a-z]+ ){0,3}(?:clinics?|providers?|practices?|hospitals?|pharmacies|health systems?|clinicians|physicians|doctors|nurses|payers|labs?|life sciences)\b/;
/** Words that say a company is in technology at all. */
const ANY_TECH =
  /\b(?:technolog\w*|tech|digital|cloud|cyber\w*|networks?|networking|internet|web|websites?|online|software|systems?|computers?|computing|developers?|development|engineer\w*|automat\w*|hosting|telecom\w*|infrastructure|devices?|hardware|robot\w*|sensors?|semiconductors?|chips?|code|coding|apps?|application|ai|artificial intelligence|machine learning|data (?:platform|infrastructure|centers?|engineering|management|analytics|science|services)|analytics|platform|electronics?|integrat\w*|erp|crm|blockchain|crypto\w*|portal|dashboard|algorithm\w*)\b/;
/** "Harborline's route planning platform", "Harborline Data platform": the product under the company's own name. */
function namesItsProduct(name: string, about: string): boolean {
  const n = key(name).replace(/ (?:inc|llc|ltd|limited|corp|corporation|co|gmbh|plc)$/, "");
  if (n.length < 3) return false;
  const at = key(about).slice(0, 300);
  const m = new RegExp(`(?:^|\\b)${n.replace(/[^a-z0-9 ]/g, "")}(?: s| ?s)? ((?:[a-z0-9]+ ){1,4})(?:platform|software|app)\\b`).exec(at);
  return !!m && !/\b(?:is|are|was|and|or|of|on|in|at|to|for|with|by|from|the|an?|use|uses|used|using|team|staff|consultants?|clients?|customers?|partners?|services?|implements?|builds?|develops?|resells?|sells?|helps?)\b/.test(m[1]);
}
/**
 * refineIndustry, and a few things the company's own words settle that it leaves alone (with RN_SITE_FACTS on). A value to
 * use instead; "" when the label on file is only the one every generic tech label gave and nothing the company says of
 * itself is about technology (a wool merchant under "IT Services": nothing is better); null when nothing changes.
 */
export function industryByWords(current: string | null | undefined, name: string, about: string, sig: IndustrySignals = {}): string | null {
  const context = `${name} ${about}`;
  const w = key(about);
  if (!current || !w) return refineIndustry(current, context, sig);
  const software = SOFTWARE_VALUES.has(current);
  const generic = current === "IT Services" || GENERIC_TECH.has(key(current));
  const loose = generic || LOOSE_VALUES.has(current);
  const to = (v: string | null) => (v && v !== current ? v : null);
  if ((software || generic || current === "Media & Content") && (MAKES_SITES.test(w) || (/\bweb design\b/.test(key(name)) && /\bwebsites?\b/.test(w))) && !SITE_TOOL.test(w)) return AGENCY_VALUE;
  if ((software || loose) && RUNS_FUNDS.test(w) && VENTURE.test(w) && !SOFTWARE_WORDS.test(w)) return "Private Equity & Venture Capital";
  if ((software || loose) && SENDS_PEOPLE.test(w) && !SOFTWARE_WORDS.test(w) && !(current === "Media & Content" && MEDIA_WORDS.test(w))) return to("Consulting & Advisory");
  if (loose && !IT_SERVICE_WORDS.test(w) && namesItsProduct(name, about)) return to(resolve("@Software", w));
  if (software && !SOFTWARE_WORDS.test(w) && !VERTICAL_WORDS.test(w) && !AI_MADE.test(w) && GIVES.test(w) && !TO_CARERS.test(w) && new Set(w.match(CARE_WORDS) ?? []).size >= 2) return "Health Care";
  if (generic && !IT_SERVICE_WORDS.test(w) && AI_MADE.test(w)) return to(resolve("@Software", w));
  const next = refineIndustry(current, context, sig);
  if (next || !generic || current !== "IT Services") return next;
  // The label stays only for want of anything better: the words have to say something of technology for it to stand.
  return w.length >= 60 && !IT_SERVICE_WORDS.test(w) && !ANY_TECH.test(key(`${context} ${sig.siteText ?? ""}`)) && !(sig.linkedinIndustry && !GENERIC_TECH.has(key(sig.linkedinIndustry)) && industryBase(sig.linkedinIndustry, "", false) === "IT Services") ? "" : null;
}
/* ---------- the industry a company's own words name, with no label on file ---------- */

/**
 * What a company calls itself or says it does, as a value: only things that are one industry whoever says them. Singular
 * where the plural is a list of customers ("law firms"). Read on key() text, so "3PL", "e-commerce" and "&" are plain words.
 */
const CALLED: [RegExp, string][] = [
  [/\bmortgage (?:broker|brokerage|lender|company|bank|loans?|lending)\b|\bhome loans?\b|\b(?:private|hard money|bridge|direct) (?:lender|lending)\b/, "Mortgage & Lending"],
  [/\binsurance (?:agency|brokerage|broker|carrier|company)\b/, "Insurance & Health Plans"],
  [/\bcredit union\b|\b(?:community|savings|national|commercial) bank\b/, "Banking & Credit Unions"],
  [/\bwealth management\b|\bfinancial (?:advisory|planning) (?:firm|practice)\b|\bregistered investment advis[eo]r\b|\bfamily office\b/, "Wealth Management & Advisory"],
  [/\b(?:private equity|venture capital|growth equity) (?:firm|fund|investor)\b|\bventure (?:studio|fund|firm)\b/, "Private Equity & Venture Capital"],
  [/\b(?:accounting|cpa|bookkeeping|tax) (?:firm|practice)\b|\b(?:accounting|bookkeeping|tax preparation) services\b/, "Accounting & Tax"],
  [/\blaw (?:firm|practice|office)\b|\battorneys at law\b/, "Law Firms & Legal Departments"],
  [/\b(?:staffing|recruiting|recruitment) (?:agency|firm|company|services)\b|\bexecutive search firm\b/, "Staffing & Recruiting"],
  [/\b(?:marketing|advertising|creative|branding|brand|digital|media|seo|design|public relations|pr|communications|social media) agency\b|\bmarketing firm\b/, "Advertising & Media Agencies"],
  [/\bconsulting (?:firm|company|practice)\b|\bconsultancy\b/, "Consulting & Advisory"],
  [/\bfreight (?:brokerage|broker|forwarder|forwarding|solutions|services|carrier|company)\b|\btrucking (?:company|services)\b|\bmotor carrier\b/, "Freight & Trucking"],
  [/\b(?:fulfillment|warehousing) (?:center|services|provider|company)\b|\be ?commerce fulfillment\b|\b3pl (?:logistics )?(?:services|provider|company)\b/, "Warehousing & Fulfillment"],
  [/\b(?:virtual|online|occupational|speech|aba|behavioral) therapy\b|\btherapy and psychiatry\b|\bpsychiatric care\b|\bprimary care\b|\burgent care\b|\bpsychiatry (?:clinic|practice)\b|\bdental care\b|\bphysical therapy\b|\b(?:medical|dental|fertility|pediatric|orthopedic|dermatology) (?:clinic|practice)\b|\bhealth system\b|\bspecialty pharmacy\b/, "Health Care"],
  [/\b(?:veterinary|animal) (?:clinic|hospital|practice)\b/, "Veterinary & Animal Health"],
  [/\bclinical stage\b|\b(?:biopharmaceutical|biopharma|biotech|biotechnology|pharmaceutical) company\b/, "Pharma & Biotech"],
  [/\bmedical device (?:company|manufacturer|maker)\b/, "Medical Devices & Diagnostics"],
  [/\bhome (?:care|health) (?:agency|provider|company)\b|\bin home care\b/, "Home Care & Aging Services"],
  [/\b(?:senior|assisted) living (?:community|communities|facility|residence|operator|provider)\b/, "Senior Living & Assisted Living"],
  [/\b(?:craft )?(?:brewery|winery|distillery)\b|\bcoffee roaster\b|\b(?:snack|beverage|food|drinks?) (?:brand|maker)\b/, "Food & Beverage CPG"],
  [/\brestaurant (?:group|chain|brand)\b|\bpizzeria\b/, "Restaurants"],
  [/\b(?:boutique|luxury|independent) hotel\b|\bhotel (?:group|collection|management company)\b/, "Hotels & Resorts"],
  [/\b(?:clothing|apparel|fashion|footwear|skincare|skin care|beauty|fragrance|cosmetics|home goods) (?:brand|label|line)\b/, "Consumer Goods & CPG (Non-Food)"],
  [/\bcannabis (?:dispensary|company|brand)\b/, "Cannabis & Hemp"],
  [/\bgeneral contract(?:or|ing)\b|\b(?:custom )?home ?builder\b|\bconstruction (?:company|firm)\b|\bleader in (?:commercial )?construction\b|\bcommercial construction\b/, "General Contractors & Builders"],
  [/\b(?:roofing|plumbing|electrical|hvac|concrete|painting|paving|mechanical) (?:contractors?|company)\b/, "Specialty Trades & Subcontractors"],
  [/\b(?:architecture|architectural|structural engineering|civil engineering|engineering) firm\b/, "Architecture, Engineering & Design"],
  [/\bcommercial real estate (?:firm|company|brokerage|developer|services)\b/, "Commercial Real Estate"],
  [/\bproperty management (?:company|firm|services)\b/, "Property Management"],
  [/\bsolar (?:energy )?(?:installer|company|contractor|developer)\b|\brenewable energy (?:company|developer|producer)\b/, "Renewable Energy & Cleantech"],
  [/\boil and gas (?:company|producer|operator)\b/, "Oil & Gas"],
  [/\b(?:contract|precision) manufactur(?:er|ing)\b|\bcnc machin(?:e shop|ing)\b|\bcustom manufacturing services\b|\bsheet metal fabrication\b|\bmetal finish(?:er|ing)\b/, "Precision & Contract Manufacturing"],
  [/\b(?:auto|automotive|collision) repair\b|\bbody shop\b/, "Auto Repair & Aftermarket"],
  [/\b(?:car|auto) dealership\b/, "Auto Dealerships"],
  [/\b(?:charter|private|independent|elementary|public) school\b|\bschool district\b/, "K-12 Schools & Districts"],
  [/\b(?:public|private|research) university\b|\bcommunity college\b/, "Higher Education"],
  [/\bpreschool\b|\b(?:childcare|child care|daycare) (?:center|provider)\b/, "Childcare & Early Education"],
  [/\bnews ?(?:room|paper)\b|\bnews (?:organization|outlet)\b|\bpodcast network\b/, "Digital Media & Publishing"],
  [/\b(?:fitness|yoga|pilates) studio\b|\bhealth club\b/, "Fitness & Wellness"],
  [/\b(?:commercial cleaning|janitorial|security guard) (?:company|services)\b/, "Cleaning, Security & Facilities Services"],
  [/\bpest control\b|\blawn care\b|\bjunk removal\b|\bhome services company\b/, "Home Services"],
  [/\btravel agency\b|\btour operator\b/, "Travel & Tourism"],
  [/\baerospace (?:company|manufacturer)\b|\bdefense contractor\b/, "Aerospace & Defense"],
  [/\bfuneral home\b/, "Funeral Homes & Cemeteries"],
  [/\bcoworking space\b/, "Coworking & Flexible Workspace"],
];
const NONPROFIT = /\b(?:non ?profit|not for profit|charity|charitable|501 ?c ?3)(?: (?:organization|organisation|corporation|foundation|association|charity|agency))?\b/;
const MANAGED_IT = /\bmanaged (?:it )?services? provider\b|\bmanaged it (?:services|provider|company)\b|\bmsp\b/;
/** Its own product is software: "a trade finance software provider", "payroll software". */
const SOFTWARE_MAKER = /\b(?:software|saas)(?: (?:and (?:[a-z]+ )?)?(?:solutions? |services )?(?:provider|company|platform|vendor|maker|suite|tool|app|product|system))?\b/;
/** Not software of its own, though the word stands there. */
const SOFTWARE_WORK = /\b(?:consult\w*|custom|bespoke|development|outsourc\w*|training|reseller|staffing|agency|engineering|testing|open source)\b/;

/**
 * The words between "we are a" and the thing: what kind of one it is. A word that turns the sentence to somebody else, or to
 * another time, ends it ("a friend to every law firm", "a platform for nonprofits", "a former law firm").
 */
const TURNS =
  /^(?:for|to|of|with|by|from|in|on|at|as|than|like|unlike|about|into|between|via|through|under|near|against|without|behind|beyond|that|which|who|whom|whose|where|when|how|why|what|if|or|not|no|never|but|because|so|a|an|the|every|any|all|each|your|you|their|his|her|its|my|former|formerly|ex|fake|favorite|favourite|alternative|answer|is|are|was|were|be|been|has|have|had|do|does|did|will|would|can|could|help|helps|serve|serves|make|makes|made|build|builds|built|use|uses|find|choose|hire|need|serving|helping|making|building|using|connecting|supporting|empowering|enabling|replacing|working|looking|seeking|hiring|buying|selling|owning|get|compare|apply|shop|buy|sell|grow|start|join|meet|learn|see|explore|discover|win|love|loves|trust|trusts)$/;
/** What an organization is called: two of them joined are two kinds of company ("a bakery and brewery"). */
const KIND = String.raw`(?:company|firm|agency|platform|provider|maker|manufacturer|retailer|distributor|wholesaler|developer|restaurant|bakery|cafe|bar|pub|school|academy|university|studio|shop|store|gym|spa|salon|club|hotel|resort|inn|farm|ranch|vineyard|gallery|museum|theater|theatre|publisher|broker|brokerage|consultancy|marketplace|hospital|clinic|pharmacy|lab|laboratory|church|bank|lender|insurer|contractor|builder|foundation|charity|incubator|accelerator|software|startup)`;
const TWO_BEFORE = new RegExp(String.raw`(?:^| )${KIND} (?:,|and)(?: |$)`);
const TWO_AFTER = new RegExp(String.raw`^ (?:,|and)(?: and)? (?:[a-z0-9]+ ){0,4}?${KIND}s?\b`);
/** What may follow the thing named: nothing, or what it does, for whom, where and since when. Never one more noun: "law firm clients", "nonprofit sponsor". */
const THEN =
  /^(?: (?:company|firm|provider|practice|clinic|center|group|business|specialist|specialists|network|team|services|organization))?(?:$| (?:,|and|for|in|serving|that|which|who|where|whose|with|specializing|specialising|(?:focused|focusing) on|based (?:in|out|near|at)|(?:dedicated|devoted|committed) to|founded|established|located|headquartered|offering|providing|delivering|representing|helping|crafting|moving|hauling|making|building|brewing|growing|bringing|caring|covering|treating|teaching|producing|protecting|managing|since|near|across|throughout|owned|built (?:on|for))(?: |$))/;
/** Words that make it another trade than the one the words alone name. */
const NOT_THIS: Record<string, RegExp> = {
  "Health Care": /\b(?:pets?|dogs?|cats?|horses?|equine|animals?|veterinary|cars?|auto|lawn|hair|skin|gut|shoes?|plants?)\b/,
  "Food & Beverage CPG": /\b(?:pets?|dogs?|cats?|horses?|animals?|birds?|fish|plants?)\b/,
  "Consulting & Advisory": /\b(?:it|cloud|data|cyber|security|engineering|environmental|geotechnical|erp|crm|salesforce|sap)\b/,
  "Banking & Credit Unions": /\b(?:food|blood|milk|image|photo|seed|time|sperm)\b/,
  "Specialty Trades & Subcontractors": /\b(?:utility|power|supply)\b/,
};
/** What stands before "we are a" when it is no plain statement: a doubt, a wish, somebody else's words. */
const SUPPOSED = /\b(?:if|whether|when|before|until|unless|once|think|thinks|thought|say|says|said|ask|asks|asked|imagine|pretend|wish|hope|like|as though|people|clients?|customers?|founders?|they|you|not)\b/;
const NAME_TAIL = /^(?:inc|llc|ltd|limited|corp|corporation|co|company|gmbh|plc|group|holdings?|lp|llp|pllc|pc|the|and)$/;
/** key(), with each comma kept as a word of its own. */
const keyed = (t: string) => t.split(",").map(key).join(" , ").replace(/\s+/g, " ").trim();

/** Each place where the sentence says what the company itself is: what follows "we are a", "<its name> is a", "as a ... , we". */
function statements(name: string, t: string): string[] {
  const out: string[] = [];
  const own = key(name).split(" ");
  while (own.length > 1 && NAME_TAIL.test(own[own.length - 1])) own.pop();
  while (own.length > 1 && own[0] === "the") own.shift();
  // "Kestrel Logistics" writes "Kestrel is a freight brokerage": the name, or its first words.
  const names = own.map((_, i) => own.slice(0, i + 1).join(" ")).filter((n, i) => i === own.length - 1 || (n.length >= 5 && !/^(?:our|this|that|there|here|what|national|american|global|united|general|first)$/.test(n))).reverse();
  const own1 = names.length > 1 ? `(?:${names.join("|")})` : names[0];
  const adv = "(?:(?:now|also|still|proudly|simply|today|first and foremost) )?";
  for (const m of t.matchAll(new RegExp(`(?:^| )(?:we are|we re) ${adv}(?:an?|the|one of the) `, "g"))) if (!SUPPOSED.test(t.slice(0, m.index))) out.push(t.slice(m.index + m[0].length));
  if (own.join("").length >= 3) {
    // The name opens the sentence, or stands behind a comma ("Based in Tulsa, Alderbrook is a ..."). Software may go without its article.
    const re = new RegExp(`(?:^|, )(?:the |at |here at )?${own1}(?:(?: ,)? (?:inc|llc|ltd|limited|corp|corporation|co|company|group|holdings?|lp|llp|pllc|pc))?(?: ,)? is ${adv}(?:(?:an?|the|one of the) |(?=(?:[a-z0-9]+ ){0,4}(?:software|saas)\\b))`, "g");
    for (const m of t.matchAll(re)) if (!SUPPOSED.test(t.slice(0, m.index))) out.push(t.slice(m.index + m[0].length));
  }
  const as = /^as an? (?=.* , (?:we|our) )/.exec(t);
  if (as) out.push(t.slice(as[0].length));
  // "Our family trucking company moves steel": its own, unless it does something for "us".
  const our = new RegExp(`^our ((?:[a-z0-9]+ ){1,6}?(?:company|firm|agency|practice|brokerage|brewery|winery|clinic)) (?:is|offers|provides|serves|specializes|delivers|builds|moves|helps|has been|has served|was founded|brings|combines|treats|designs|makes|operates|represents)\\b(?!.*\\bus\\b)`).exec(t);
  if (our) out.push(our[1]);
  return out;
}
/** Whether `re` is what a statement says the company is: it comes first, with nothing but its own kind before it and no other noun behind it. */
function named(re: RegExp, statement: string, value = ""): boolean {
  for (const m of statement.matchAll(new RegExp(re.source, "g"))) {
    const before = statement.slice(0, m.index).trim();
    const words = before ? before.split(" ") : [];
    if (words.length > 10 || words.some((x) => TURNS.test(x)) || TWO_BEFORE.test(before)) continue;
    const after = statement.slice(m.index + m[0].length);
    if (!THEN.test(after) || TWO_AFTER.test(after) || NOT_THIS[value]?.test(`${before} ${m[0]}`)) continue;
    return true;
  }
  return false;
}

/** A title, or a part of it, that is only the product: "Construction Management Software". */
const TITLE_SOFTWARE = /^(?:[a-z0-9]+ ){1,7}(?:software|crm|saas)(?: platform| app| and app)?(?: for (?:[a-z0-9]+ ?){1,5})?$/;
/** A software company's closest value. That it uses artificial intelligence, as most say now, does not make it a maker of it. */
const softwareOf = (w: string): string | null => {
  const v = resolve("@Software", w);
  return v === "Deep Tech / AI" ? "SaaS" : v;
};

/**
 * The industry a company's own words name when no label is on file (a company a job board brought in has none), or null.
 * Only what it says of itself counts: "we are a", "<its name> is a", "our ... company", or a part of its homepage's `title`.
 * What it makes, whom it serves, a founder's past, a review and a slogan say nothing. One value only: words that fit two
 * industries give nothing, and a company with a word of software in its text is never filed under the industry it sells to.
 */
export function industryFromWords(name: string, about: string | null | undefined, title?: string | null): string | null {
  // Somebody's quoted words are not the company's.
  const text = String(about ?? "").slice(0, 900).replace(/["“][^"“”]{0,600}(?:["”]|$)/g, " ").replace(/\b(Inc|Ltd|Corp|Co)\.(?=\s+[a-z])/g, "$1");
  const head = String(title ?? "").slice(0, 200);
  const w = key(`${text} ${head}`);
  if (w.length < 20) return null;
  const says = text.split(/[.!?;:|•·\n]+(?:\s|$)|\s[–—-]\s/).map(keyed).filter(Boolean).flatMap((t) => statements(name, t));
  const parts = head.split(/[.!?;:|•·\n]+(?:\s|$)|\s?[–—-]\s/).map(keyed).filter((t) => t && key(t) !== key(name)).map((t) => t.replace(/^(?:an?|the|welcome to) /, "")).filter((t) => !/^(?:best|top|\d+) /.test(t));
  const all = [...says, ...parts];
  const is = (re: RegExp, value?: string) => all.some((t) => named(re, t, value));
  if (is(NONPROFIT)) return "Nonprofit & Associations";
  if (is(MANAGED_IT)) return "IT Services";
  if (!IT_SERVICE_WORDS.test(w)) {
    const makes = says.some((t) => named(SOFTWARE_MAKER, t) && !SOFTWARE_WORK.test(t.slice(0, SOFTWARE_MAKER.exec(t)!.index + 30)));
    if (makes || namesItsProduct(name, text) || parts.some((t) => TITLE_SOFTWARE.test(t) && !t.replace(/ for .*/, "").split(" ").some((x) => TURNS.test(x)) && !SOFTWARE_WORK.test(t))) return softwareOf(w);
  }
  if (SOFTWARE_WORDS.test(w) || AI_MADE.test(w) || /\b(?:technology|tech(?! enabled)|tools?|marketplace|automat\w*|directory)\b/.test(w)) return null;
  const said = new Set(CALLED.filter(([re, v]) => is(re, v)).map(([, v]) => v));
  return said.size === 1 ? [...said][0] : null;
}

/** The company's own words say it sends its people into other companies: a supplier of fractional talent, never a company that hires it. */
export const sendsPeople = (about: string | null | undefined): boolean => SENDS_PEOPLE.test(key(about ?? ""));

/**
 * An industry as one of RN_INDUSTRIES, or null when nothing is close enough. `context` is the
 * company's own words (its name and About): they pick between close values ("pharmaceutical"
 * is Pharma & Biotech, "staffing" Staffing & Recruiting). `legacy`: the value is one of our
 * earlier tags even where today's list has the same name (Health Care, Education, SaaS), so the
 * context may refine it. A Crunchbase list ("Artificial Intelligence, Transportation") reads
 * its first name that maps.
 */
export function industryOf(raw: unknown, context = "", legacy = false): string | null {
  const base = industryBase(raw, context, legacy);
  // "Property management software" in the company's own words: a software company, whatever a source's label says.
  // A value already on today's list (a member's own pick, or one read before) is taken as it is.
  const exact = RN_INDUSTRIES.includes(String(raw ?? "").trim()) && !legacy;
  if (String(raw ?? "").trim() && !exact && !(base && SOFTWARE_VALUES.has(base)) && selfSoftware(context)) return resolve("@Software", key(context));
  return base;
}
function industryBase(raw: unknown, context: string, legacy: boolean): string | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const table = industryTable();
  // An earlier tag's own words ("Hardware & Networking", "Energy & Mining") say nothing about which value in it fits: only the company's do.
  const words = key(FAMILIES[text] ? context : `${text} ${context}`);
  const k = key(text);
  if (GENERIC_TECH.has(k)) {
    const own = genericTech(table.get(k) ?? "@Software & IT Services", context);
    if (own !== undefined) return own;
  }
  if (legacy && FAMILIES[text]) return resolve(`@${text}`, words);
  const whole = table.get(k);
  if (whole) return resolve(whole, words);
  for (const p of text.split(/[;,|/]/).map((x) => key(x)).filter(Boolean)) {
    const hit = table.get(p);
    if (hit) return resolve(hit, words);
  }
  for (const [re, target] of KEYWORDS) if (re.test(k)) return resolve(target, words);
  return null;
}

/* ---------- numbers and ranges ---------- */

const UNIT: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mm: 1e6, mil: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 };

/** The numbers a text names: "51-200" -> 51 to 200, "< $1M" -> 0 to 1M, "10,001+" -> 10001 and up, "1-5M" -> 1M to 5M. */
function range(raw: string): { lo: number; hi: number } | null {
  const t = raw.trim().toLowerCase().replace(/[–—−]/g, "-").replace(/_/g, " ");
  // "1m_5m|5m_20m" (Crunchbase): every band it names, end to end.
  if (t.includes("|")) {
    const xs = t.split("|").map((p) => range(p)).filter((x): x is { lo: number; hi: number } => !!x);
    return xs.length ? { lo: Math.min(...xs.map((x) => x.lo)), hi: Math.max(...xs.map((x) => x.hi)) } : null;
  }
  const toks = [...t.matchAll(/(\d+(?:[.,]\d+)*)\s*(k|thousand|mm|mil|million|m|bn|billion|b)?(?![a-z])/g)].map((m) => ({
    n: Number(m[1].replace(/,(?=\d{3}\b)/g, "").replace(",", ".")),
    u: m[2] ? UNIT[m[2]] : 0,
  }));
  if (!toks.length || toks.some((x) => !Number.isFinite(x.n))) return null;
  // A number with no unit takes the next one's ("1-5M" is 1M to 5M).
  for (let i = toks.length - 2; i >= 0; i--) if (!toks[i].u) toks[i].u = toks[i + 1].u;
  const nums = toks.map((x) => x.n * (x.u || 1));
  if (/^(<|under|less than|below|up to)/.test(t)) return { lo: 0, hi: nums[0] };
  if (nums.length === 1 && /\+|plus|over|more than|above|>/.test(t)) return { lo: nums[0], hi: Infinity };
  return nums.length >= 2 ? { lo: Math.min(nums[0], nums[1]), hi: Math.max(nums[0], nums[1]) } : { lo: nums[0], hi: nums[0] };
}
/** The middle of a range, geometric (a band of 1 to 100 is about 10), or its one end when the other is open. */
function middle(r: { lo: number; hi: number }): number {
  if (r.hi === Infinity) return r.lo;
  if (r.lo <= 0) return r.hi / 2;
  return Math.sqrt(r.lo * r.hi);
}

/** Employees as one of RN_EMPLOYEES: "75", "51-200", "1001-5000", "11_50", "10,001+", or null. */
export function employeeBand(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!text) return null;
  if (RN_EMPLOYEES.includes(text)) return text;
  if (/^(self employed|self-employed|myself|just me|solo)$/i.test(text)) return "1–10";
  if (/[$€£]/.test(text)) return null;
  const r = range(text);
  if (!r) return null;
  const n = r.hi === Infinity ? r.lo : r.lo >= 1 && r.hi >= 1 && r.lo !== r.hi ? middle(r) : r.hi;
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n <= 10) return "1–10";
  if (n <= 50) return "11–50";
  if (n <= 200) return "51–200";
  if (n <= 500) return "201–500";
  if (n <= 1000) return "501–1,000";
  return "1,001+";
}

/** Yearly revenue as one of RN_REVENUE: "$12M", "< $1M", "$1M-$5M", "0-500K", "1m_5m", "50m_plus", "Pre-revenue", or null. */
export function revenueBand(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!text) return null;
  if (RN_REVENUE.includes(text)) return text;
  if (/^(pre[\s_-]?revenue|no revenue|\$?0)$/i.test(text)) return "Pre-revenue";
  // A bare number is dollars; "1m", "$5M" carry their own unit.
  const r = range(text);
  if (!r) return null;
  const n = r.hi === Infinity ? r.lo : middle(r);
  if (!Number.isFinite(n) || n < 0) return null;
  if (n === 0) return "Pre-revenue";
  if (n < 1e6) return "Under $1M";
  if (n < 5e6) return "$1M–$5M";
  if (n < 20e6) return "$5M–$20M";
  if (n < 50e6) return "$20M–$50M";
  return "$50M+";
}

/** A value of a standard list field (industry, employees, revenue) as its standard value, or null. Any other field: as it was. */
export function toStandard(field: string, raw: unknown, context = "", legacy = false): string | null {
  if (field === "industry") return industryOf(raw, context, legacy);
  if (field === "employees") return employeeBand(raw);
  if (field === "revenue") return revenueBand(raw);
  const v = String(raw ?? "").trim();
  return v || null;
}
/** The fields with a standard list. */
export const STANDARD_FIELDS = new Set(["industry", "employees", "revenue"]);
