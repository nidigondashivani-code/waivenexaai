import type { Language } from './dialogue.js';

export interface Guide {
  category: string;
  topic: string;
  questions: string[];
  answer: string;
  translations?: Partial<Record<Language, string>>;
}

// Only public product guidance belongs here. Keep UI labels recognizable across languages.
export const productGuides: Guide[] = [
  {
    category: 'account', topic: 'team',
    questions: [
      'How do I create an employee?', 'Add a user to my organization', 'I am unable to create employee',
      'How to add staff in dashboard', 'How do I create a user?', 'Employee kaise add karu',
      'Cannot add an employee in organization dashboard', 'Where is the create user button?',
      'कर्मचारी कैसे जोड़ें', 'नवीन कर्मचारी कसा जोडायचा आहे', 'ఉద్యోగిని ఎలా చేర్చాలి',
    ],
    answer: 'As the organization owner, open Users → Create user. Enter the email and first and last names, choose Employee, then select Create user. You can assign a department now or edit the user later.',
    translations: {
      hi: 'संगठन के मालिक के रूप में Users → Create user खोलें। ईमेल, नाम और उपनाम भरें। Employee चुनें और Create user दबाएँ। विभाग बाद में भी चुन सकते हैं।',
      mr: 'संस्थेचे मालक म्हणून Users → Create user उघडा. ईमेल, नाव आणि आडनाव भरा. Employee निवडा आणि Create user दाबा. विभाग नंतरही निवडता येतो.',
      te: 'సంస్థ యజమానిగా Users → Create user తెరవండి. ఇమెయిల్, పేరు, ఇంటిపేరు నమోదు చేయండి. Employee ఎంచుకుని Create user నొక్కండి. విభాగాన్ని తర్వాత కూడా ఎంచుకోవచ్చు.',
      hinglish: 'Organization owner ke taur par Users → Create user kholen. Email, first name aur last name bharen. Employee select karke Create user dabayen. Department baad mein bhi assign kar sakte hain.',
    },
  },
  {
    category: 'account', topic: 'team',
    questions: [
      'I cannot select a department', 'Department dropdown is empty', 'Department list not loading',
      'Unable to select department', 'Choose the department they will work in', 'No departments yet',
      'Department field has no options',
      'Department select nahi ho raha', 'विभाग नहीं चुन पा रहा हूँ', 'विभाग निवडता येत नाही', 'విభాగం ఎంచుకోలేకపోతున్నాను',
    ],
    answer: 'If the list failed to load, select Retry loading departments. If it says No departments yet, an owner can add the suggested departments below the field or create one under Departments. Then select the department from the list. A job title alone does not assign it.',
    translations: {
      hi: 'सूची लोड नहीं हुई तो Retry loading departments दबाएँ। सूची खाली है तो संगठन के मालिक Departments में विभाग बना सकते हैं। फिर फ़ॉर्म में विभाग चुनें।',
      mr: 'यादी लोड झाली नाही तर Retry loading departments दाबा. यादी रिकामी असल्यास संस्थेचे मालक Departments मध्ये विभाग तयार करू शकतात. मग फॉर्ममध्ये विभाग निवडा.',
      te: 'జాబితా కనిపించకపోతే Retry loading departments నొక్కండి. జాబితా ఖాళీగా ఉంటే సంస్థ యజమాని Departments లో విభాగాన్ని సృష్టించవచ్చు. తర్వాత ఫారమ్‌లో విభాగాన్ని ఎంచుకోండి.',
      hinglish: 'List load nahi hui to Retry loading departments dabayen. List khali hai to owner Departments mein department bana sakte hain. Phir form mein department select karein.',
    },
  },
  {
    category: 'account', topic: 'team',
    questions: ['Is department mandatory?', 'Can I create a user without a department?', 'Invite requires department', 'Can I assign department later?'],
    answer: 'Create user lets an owner add an employee without a department. An employee invitation requires a department. To assign one later, open Users, edit the employee, select Department and save.',
  },
  {
    category: 'account', topic: 'team',
    questions: ['How do I change an employee department?', 'Move a user to Sales', 'Assign a department to a member'],
    answer: 'The organization owner can open Users, edit the employee, change Department and save. Review team memberships too, since teams can give access to other departments.',
  },
  {
    category: 'account', topic: 'team',
    questions: ['Email already has an account', 'Can I add an existing GAVOX user?', 'Will adding a user reset their password?'],
    answer: 'Check Users first to see if the person already belongs to this organization. If they have a GAVOX account elsewhere, use Create user with their existing email. They keep their profile and password.',
  },
  {
    category: 'account', topic: 'team',
    questions: ['My employee cannot see agents', 'Why is my department knowledge missing?', 'Member cannot access team resources'],
    answer: 'Check the active organization first. Ask the owner to verify the employee’s department, teams and permissions against the resource they need. Grant only the access needed for their work.',
  },
  {
    category: 'products', topic: 'agents',
    questions: ['Create an AI voice employee', 'How do I build a voice agent?', 'How to make a voice bot', 'वॉइस एजेंट कैसे बनाएं', 'व्हॉइस एजंट कसा तयार करायचा आहे', 'వాయిస్ ఏజెంట్ ఎలా తయారు చేయాలి'],
    answer: 'Open Voice Agents and start a new agent. Describe its job, choose a voice and connect approved knowledge. Before publishing, simulate a typical question and one that should be handed to a person.',
    translations: {
      hi: 'Voice Agents में नया एजेंट बनाएँ। उसका काम लिखें, आवाज़ चुनें और स्वीकृत जानकारी जोड़ें। प्रकाशित करने से पहले एक सामान्य सवाल और एक ऐसा सवाल पूछें जिसमें इंसान की मदद चाहिए।',
      mr: 'Voice Agents मध्ये नवीन एजंट तयार करा. त्याचे काम लिहा, आवाज निवडा आणि मंजूर माहिती जोडा. प्रकाशित करण्यापूर्वी नेहमीचा प्रश्न आणि मानवी मदत लागणारा प्रश्न विचारून चाचणी करा.',
      te: 'Voice Agents లో కొత్త ఏజెంట్‌ను సృష్టించండి. దాని పని వివరించి, వాయిస్ ఎంచుకుని, ఆమోదించిన సమాచారాన్ని జోడించండి. ప్రచురించే ముందు సాధారణ ప్రశ్నతో, మనిషి సహాయం అవసరమైన ప్రశ్నతో పరీక్షించండి.',
    },
  },
  {
    category: 'products', topic: 'knowledge',
    questions: ['How do I train my chatbot?', 'Train my agent on company FAQs', 'Add more answers to my voice agent', 'My bot gives outdated answers'],
    answer: 'For your own agent, update the approved FAQs in Knowledge Intelligence, remove conflicting versions and wait for indexing. Check that the agent uses the correct knowledge base. Test the same question in several ways and verify each answer against the source.',
  },
  {
    category: 'products', topic: 'languages',
    questions: ['How do I change chat language?', 'Chatbot replies in the wrong language', 'How to select language', 'भाषा कैसे बदलें', 'भाषा कशी बदलायची', 'భాష ఎలా మార్చాలి'],
    answer: 'Use the language menu above the message box. Choose English, Hindi, Marathi or Telugu for your next reply, or select Auto-detect language. This changes support chat replies only.',
    translations: {
      hi: 'संदेश बॉक्स के ऊपर भाषा मेनू खोलें। अगले जवाब के लिए अंग्रेज़ी, हिन्दी, मराठी या तेलुगु चुनें। अपने आप भाषा पहचानने के लिए Auto-detect language चुनें।',
      mr: 'संदेशाच्या चौकटीवरील भाषा मेनू उघडा. पुढील उत्तरासाठी इंग्रजी, हिंदी, मराठी किंवा तेलुगू निवडा. भाषा आपोआप ओळखण्यासाठी Auto-detect language निवडा.',
      te: 'మెసేజ్ బాక్స్ పైన భాష మెనూ తెరవండి. తదుపరి సమాధానం కోసం ఇంగ్లీష్, హిందీ, మరాఠీ లేదా తెలుగు ఎంచుకోండి. భాషను స్వయంగా గుర్తించడానికి Auto-detect language ఎంచుకోండి.',
    },
  },
];
