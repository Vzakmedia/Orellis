type AuthEmailError={code?:string;message?:string;status?:number}|null|undefined;

export function authEmailFailure(error:AuthEmailError,action:"invite"|"password_reset"){
 const code=String(error?.code||"").toLowerCase(),detail=String(error?.message||"").toLowerCase(),status=Number(error?.status||0);
 if(code.includes("user_already_exists")||/already (been )?registered|already exists|email address.*in use/.test(detail))
  return {status:409,message:"This email already has a Supabase Auth identity. Link the existing identity to the pending profile or use password reset; do not send another invitation."};
 if(status===429||code.includes("rate")||/rate limit|too many|only request this after/.test(detail))
  return {status:429,message:"Supabase Auth email is temporarily rate-limited. Wait for the configured cooldown, then retry once."};
 if(code.includes("redirect")||/redirect.*(not allowed|invalid)|site url/.test(detail))
  return {status:400,message:"Supabase rejected the authentication redirect. Confirm the Site URL and allow https://orellis.org/auth/complete in Authentication URL Configuration."};
 if(code.includes("email")||code.includes("smtp")||/smtp|sending (invite|email)|send.*email|email.*failed/.test(detail))
  return {status:503,message:"Supabase could not submit the message through Resend SMTP. Confirm custom SMTP is enabled with host smtp.resend.com, port 465, username resend, the current Resend API key as password, and a sender address on orellis.org."};
 return {status:400,message:action==="invite"
  ?"Supabase rejected the invitation. Check Authentication logs for the matching request before retrying; verify the Auth user does not already exist."
  :"Supabase rejected the password-reset email. Check Authentication logs for the matching request before retrying."};
}
