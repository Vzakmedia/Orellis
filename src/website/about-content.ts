export const homeCareNotice='Home care is subject to Maryland Residential Service Agency (RSA) licensing and authorized scope.';
export const staffingNotice='Facility staffing is subject to Maryland Health Care Staff Agency (HCSA) licensing and authorized scope.';
export const aboutDivisions=[
 {name:'Orellis Home Care',subtitle:'A separate pathway for individuals and families',icon:'Home',number:'01',body:'Families can ask about support at home and what to expect from an assessment.',notice:homeCareNotice,features:['Companionship inquiries','Daily living support inquiries'],cta:'Explore home care',href:'/website/home-care'},
 {name:'Orellis Healthcare Staffing',subtitle:'Workforce coordination for Maryland facilities',icon:'Credentials',number:'02',body:'We welcome facility inquiries for intended RN, LPN, CNA, GNA, and CMT staffing categories.',notice:staffingNotice,features:['Shift coverage inquiries','Agency-coordinated credential review'],cta:'Explore facility staffing',href:'/website#facilities'},
];
export const aboutStandards=[
 {icon:'user',title:'Clear onboarding steps',body:'Our team explains screening, credential review, and role requirements. Completing a step does not guarantee employment or assignment.'},
 {icon:'shield',title:'Licensing and scope',body:'Home care and facility staffing are separate. Each is subject to applicable Maryland licensing and authorized scope.'},
 {icon:'heart',title:'Clear next steps for families',body:'Families can start with a general inquiry and ask what an assessment would involve. Care is not booked through the public site.'},
 {icon:'lock',title:'Role-based access',body:'Authorized families, facilities, and professionals can use their assigned accounts in supported mobile or desktop browsers. Administrators oversee access and operations.',note:'Public visitors cannot use the workspace to view private records or request emergency assistance.'},
];
export const aboutValues=[
 {title:'Dignity First',body:'We treat every care recipient like family—protecting privacy, honoring personal routines, and fostering independence at home.'},
 {title:'Clinical Integrity',body:'We never cut corners on credentialing, scope of practice, or RN supervision—because safe care starts with verified clinical standards.'},
 {title:'Workforce Respect',body:'We aim to give healthcare professionals clear expectations and a straightforward onboarding process.'},
 {title:'Transparency',body:'We explain what our technology can do and what still requires review or direct confirmation.'},
];
const inquiryMessages={
 'home-care':{title:'Free home care assessment inquiry',body:'You’re asking about a free home care assessment. Contact the agency below to discuss your needs and appointment availability. No assessment has been scheduled.'},
 'facility-staffing':{title:'Facility staffing coverage inquiry',body:'You’re asking about nursing or care staffing for a facility. Contact the agency below to discuss your staffing needs. No coverage or clinician assignment has been confirmed.'},
 'careers':{title:'Healthcare career inquiry',body:'Tell us about your role and preferred work setting. Please don’t send credentials or other sensitive documents here. No employment or placement has been confirmed.'},
};
export function getWebsiteInquiry(search:string){
 const value=new URLSearchParams(search).get('inquiry');
 return value==='home-care'||value==='facility-staffing'||value==='careers'?inquiryMessages[value]:null;
}
