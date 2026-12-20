export interface FirebaseEmailTemplateSpec {
  id: 'password_reset' | 'email_verification' | 'email_change' | 'email_link_signin';
  title: string;
  senderName: string;
  replyTo: string;
  subject: string;
  body: string;
}

export const AUTH_ACTION_PATH = '/auth/action';
export const AUTH_TEMPLATE_SENDER_NAME = 'FortTran';
export const AUTH_TEMPLATE_REPLY_TO = 'anyifortune6@gmail.com';

export const FIREBASE_EMAIL_TEMPLATES: FirebaseEmailTemplateSpec[] = [
  {
    id: 'password_reset',
    title: 'Password Reset',
    senderName: AUTH_TEMPLATE_SENDER_NAME,
    replyTo: AUTH_TEMPLATE_REPLY_TO,
    subject: 'Reset your FortTran password',
    body: [
      'Hello %DISPLAY_NAME%,',
      '',
      'We received a request to reset the password for your FortTran account (%EMAIL%).',
      '',
      'Click the link below to choose a new password:',
      '%LINK%',
      '',
      'If you did not ask to reset your password, you can safely ignore this email—your account remains secure.',
      '',
      '— The FortTran Team',
    ].join('\n'),
  },
  {
    id: 'email_verification',
    title: 'Email Address Verification',
    senderName: AUTH_TEMPLATE_SENDER_NAME,
    replyTo: AUTH_TEMPLATE_REPLY_TO,
    subject: 'Verify your email for FortTran',
    body: [
      'Hello %DISPLAY_NAME%,',
      '',
      'Welcome to FortTran! Please confirm your email address (%EMAIL%) by clicking the link below:',
      '%LINK%',
      '',
      'If you did not create a FortTran account, you can ignore this message.',
      '',
      '— The FortTran Team',
    ].join('\n'),
  },
  {
    id: 'email_change',
    title: 'Email Address Change',
    senderName: AUTH_TEMPLATE_SENDER_NAME,
    replyTo: AUTH_TEMPLATE_REPLY_TO,
    subject: 'Confirm your email change on FortTran',
    body: [
      'Hello %DISPLAY_NAME%,',
      '',
      'Your FortTran sign-in email address is being changed to %NEW_EMAIL%.',
      '',
      'If you did not request this change, click the link below right away to restore your previous email address:',
      '%LINK%',
      '',
      '— The FortTran Team',
    ].join('\n'),
  },
  {
    id: 'email_link_signin',
    title: 'Passwordless Email Sign-In Link',
    senderName: AUTH_TEMPLATE_SENDER_NAME,
    replyTo: AUTH_TEMPLATE_REPLY_TO,
    subject: 'Your FortTran sign-in link',
    body: [
      'Hello,',
      '',
      'Use the secure link below to sign in to your FortTran account (%EMAIL%):',
      '%LINK%',
      '',
      'This link expires shortly and can only be used once. If you did not request it, you can ignore this email.',
      '',
      '— The FortTran Team',
    ].join('\n'),
  },
];
