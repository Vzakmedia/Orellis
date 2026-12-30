export const aboutDivisions=[
 {name:'Orellis Home Care',subtitle:'In-Home Care & Private-Duty Nursing',icon:'Home',number:'01',body:'We help seniors and adults live safely and independently at home with individualized care plans overseen by a Maryland-licensed Supervising Registered Nurse. Services include companion and homemaker support, hands-on personal care (ADLs), RN-delegated medication administration, private-duty skilled nursing, and 72-hour post-hospital transition care.',features:['Companion & homemaker support','Personal care & daily living','Private-duty skilled nursing','Post-hospital transition care'],cta:'Explore home care',href:'/website?inquiry=home-care#contact'},
 {name:'Orellis Healthcare Staffing',subtitle:'Facility & Hospital Clinical Staffing',icon:'Credentials',number:'02',body:'We partner with Directors of Nursing, nurse managers, and facility schedulers to fill urgent call-outs, multi-week block schedules, and temp-to-perm placements with pre-credentialed RNs, LPNs, CNAs, and GNAs—complete with COMAR 10.07.03 verification packets delivered prior to Shift 1.',features:['Urgent call-out coverage','Multi-week block schedules','Temp-to-perm placements','Agency-coordinated credential packets'],cta:'Explore staffing coverage',href:'/website?inquiry=facility-staffing#contact'},
];
export const aboutStandards=[
 {icon:'user',title:'100% W-2 Insured & Vetted Workforce',body:'In strict compliance with Maryland law (Health-General §19-4A-11), every caregiver and nurse on our roster is a directly employed, W-2 team member—never an unvetted gig contractor. Every clinician is covered by Workers’ Compensation, General Liability, and Medical Professional Liability insurance.'},
 {icon:'shield',title:'Rigorous Maryland OHCQ Compliance',body:'Our policies and clinical operations are built to meet and exceed Maryland Office of Health Care Quality (OHCQ) regulations under COMAR 10.07.03 (Health Care Staff Agencies) and COMAR 10.07.05 (Residential Service Agencies), including Maryland CJIS/FBI criminal background checks, primary-source Maryland Board of Nursing verification, baseline TB screening, AHA BLS/CPR certification, and hands-on RN competency validation.'},
 {icon:'heart',title:'Clinician-Led Oversight',body:'Our Supervising Registered Nurse conducts thorough in-home functional and home-safety assessments prior to starting personal care, establishes individualized care plans, and performs regular 45- and 120-day supervisory visits.'},
 {icon:'lock',title:'Real-Time Family & Facility Transparency',body:'Through our Orellis Care Partners web and mobile platform, families access authorized care updates and recorded visit times, while facility partners manage shifts and export the credential records available to their account. Shared records connect the web and mobile experience.',note:'Current platform scope: visit times are recorded, not GPS-verified. Geofence verification, automatic credential verification, instant automated compliance-packet delivery, and monitored 24/7 app alerts are not enabled.'},
];
export const aboutValues=[
 {title:'Dignity First',body:'We treat every care recipient like family—protecting privacy, honoring personal routines, and fostering independence at home.'},
 {title:'Clinical Integrity',body:'We never cut corners on credentialing, scope of practice, or RN supervision—because safe care starts with verified clinical standards.'},
 {title:'Workforce Respect',body:'Stronger care begins with a supported workforce. We invest in our W-2 caregivers and nurses with competitive pay, clear expectations, and 24/7 clinical backup.'},
 {title:'Radical Transparency',body:'No surprise staffing swaps or unanswered calls—families and facility partners stay informed through shared scheduling, recorded visit logs, and direct Maryland dispatch coordination.'},
];
const inquiryMessages={
 'home-care':{title:'Free home care assessment inquiry',body:'You’re asking about a free home care assessment. Contact the agency below to discuss your needs and appointment availability. No assessment has been scheduled.'},
 'facility-staffing':{title:'Facility staffing coverage inquiry',body:'You’re asking about nursing or care staffing for a facility. Contact the agency below to discuss your staffing needs. No coverage or clinician assignment has been confirmed.'},
};
export function getWebsiteInquiry(search:string){
 const value=new URLSearchParams(search).get('inquiry');
 return value==='home-care'||value==='facility-staffing'?inquiryMessages[value]:null;
}
