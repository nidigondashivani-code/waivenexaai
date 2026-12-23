export const troubleshooting = [
  ['otp','otp verification code resend one-time email ओटीपी सत्यापन ఓటీపీ','Verification email',
    'A delayed or filtered email can block verification. Check the address and spam folder, wait for the resend timer, then request one new code. Use the newest code only on the verification page.'],
  ['reset','forgot password reset link recovery पासवर्ड विसरलो पासवर्ड रीसेट పాస్వర్డ్','Password recovery',
    'An old link may have expired. Open Forgot password, enter the registered address and check spam. Use only the latest reset link in the same browser.','/forgot-password'],
  ['oauth','google microsoft oauth single sign-on popup','Social sign-in',
    'A blocked popup or a different account can interrupt sign-in. Use a provider shown on the login page. Allow popups for this site, select the original account and retry. If Microsoft is absent, ask your administrator whether it is enabled.','/login'],
  ['register','register registration signup','Create an account',
    'Open registration and use an email you can access. Complete email verification, then follow the setup wizard. If the address is already registered, try signing in or password recovery.','/register'],
  ['login','login log in sign in signin registration register invalid credentials password लॉगिन साइन प्रवेश లాగిన్','Login help',
    'Check that the email matches your registration and Caps Lock is off. Use the original sign-in method. Complete email verification if prompted. For a forgotten password use Forgot password.','/login'],
  ['microphone','microphone mic recording permission माइक मायक्रोफोन మైక్','Microphone access',
    'A browser or operating system permission may be blocking input. Allow microphone access for this site, select the right input device, close competing apps and reload.'],
  ['preview','preview audio playback sound silent speaker आवाज ध्वनी ఆడియో','Voice preview',
    'Check device volume and the selected output, unmute the tab, then press Play manually. If only one sample fails, try another voice. A missing sample or provider configuration can prevent playback.'],
  ['upload','upload file pdf import indexing अपलोड ఫైల్','Knowledge uploads',
    'Check the selected knowledge base and upload permissions. Verify the file type and size shown in the form. Try a small readable document and check its indexing status before searching.'],
  ['activation','activation payment charged pending receipt invoice भुगतान पेमेंट చెల్లింపు','Subscription activation',
    'A payment confirmation may still be processing. Confirm the organization and check Billing for the subscription status. Refresh once. If charged but inactive, open a ticket with the time and plan name. Do not pay again.'],
  ['configuration','configuration configure setup fails','Agent configuration',
    'Select the intended workspace. Check required agent fields, assigned voice and knowledge sources. Save, then test with a short prompt. Ask the owner to check provider access and credits.'],
  ['api','api connectivity connection endpoint timeout 401 403 429','API connectivity',
    'Check the API base URL and network. For 401 sign in again, for 403 check permissions with your owner, and for 429 wait before retrying. Provide the status and request ID only when escalating.'],
  ['slow','slow latency performance lag loading धीमा హ్యాంగ్','Performance',
    'Check whether other pages are slow, try a stable connection and reload in a private window. If it persists, note the page, browser and approximate time.'],
  ['integrations','integration integrations connect slack webhook एकीकरण ఇంటిగ్రేషన్','Integrations',
    'Available connectors depend on configuration. Open Integrations, check access and provider authorization, then reconnect the correct account if needed. Check webhook delivery status. Never paste keys here.'],
  ['navigation','navigation dashboard missing menu access denied डैशबोर्ड డాష్‌బోర్డ్','Dashboard navigation',
    'Open the menu in the top left on small screens. Confirm the organization and workspace. If a menu item is missing, ask an owner to check your assigned permissions.'],
] as const;

export class TroubleshootingService {
  next(id:string){
    const prompts:Record<string,string>={
      preview:'Does a different sample play through headphones? If so, check the original voice and speaker selection.',
      microphone:'Does the input meter move in device settings? If it does, close other recording tabs and retry.',
      upload:'Does a small plain-text file work in the same collection? This helps separate file issues from access problems.',
      login:'Does the original sign-in method work in a private window? Check whether you used a social provider.',
      oauth:'Does the popup open and then close, or never appear? Check site permissions before trying again.',
      activation:'Is the payment pending or completed? Avoid another payment until billing confirms the status.',
      configuration:'Does the agent respond to a simple greeting in the test panel? Compare that with a knowledge question.',
      api:'Which HTTP status came back? Please omit headers and credentials.',
      integrations:'Can you reconnect the same account? Check whether the provider revoked access.',
      slow:'Is only one page affected? Compare another device on the same network.',
    };
    return (prompts[id]??'Which step failed, and what non-sensitive error did you see?')+
      ' If this persists, use Create ticket for human help.';
  }
  steps(text:string) {
    return text.split(/(?<=\.) /).map((s,i)=>`${i+1}. ${s}`).join('\n')+
      '\nDid that resolve the issue? If not, tell me the step that failed.';
  }
}
