/**
 * Pure message builders for authentication emails.
 * Keeps URL construction and template payloads out of event listeners.
 */
function buildWelcomeEmail({
  user,
  hostUrl,
  rawToken,
  siteUrl = "uriel.com",
  companyName = "Uriel",
}) {
  const confirmationUrl = `${hostUrl}/api/v1/auth/confirm-email?token=${rawToken}`;
  return {
    to: user.email,
    subject: "Email Confirmation",
    template: "welcome",
    data: {
      name: user.firstName,
      confirmationUrl,
      logoUrl: `${hostUrl}/images/uriel_bg.png`,
      siteUrl,
      User_name: user.firstName,
      User_email: user.email,
      companyName,
    },
  };
}

function buildPasswordResetEmail({
  user,
  hostUrl,
  rawToken,
  siteUrl = "uriel.com",
  companyName = "Uriel",
  expiryHours = 1,
}) {
  const confirmationUrl = `${hostUrl}/new_password_form.html?token=${rawToken}`;
  return {
    to: user.email,
    subject: "Password Recovery",
    template: "password",
    data: {
      name: user.firstName,
      confirmationUrl,
      siteUrl,
      logoUrl: `${hostUrl}/images/uriel_bg.png`,
      User_name: user.firstName,
      User_email: user.email,
      companyName,
      expiryHours,
    },
  };
}

module.exports = {
  buildWelcomeEmail,
  buildPasswordResetEmail,
};
