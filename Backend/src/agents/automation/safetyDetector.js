/**
 * Conservative safety blocker detector.
 * Detects CAPTCHA, OTP, 2FA, login walls, and anti-bot challenges.
 * When in doubt, returns blocked: true so the user handles it manually.
 */
function detectSafetyBlockers(pageHtml = '', pageUrl = '') {
    const html = String(pageHtml || '').toLowerCase();
    const url = String(pageUrl || '').toLowerCase();

    const captcha =
        html.includes('g-recaptcha') ||
        html.includes('recaptcha') ||
        html.includes('h-captcha') ||
        html.includes('hcaptcha') ||
        html.includes('cf-turnstile') ||
        html.includes('challenges.cloudflare.com') ||
        /\bcaptcha\b/i.test(html);

    const otp =
        html.includes('autocomplete="one-time-code"') ||
        html.includes("autocomplete='one-time-code'") ||
        /name=["'][^"']*(?:otp|verification[_-]?code)[^"']*["']/i.test(html) ||
        html.includes('enter the code') ||
        html.includes('verification code') ||
        html.includes('one-time code');

    const twoFactor =
        html.includes('two-factor') ||
        html.includes('2-step') ||
        html.includes('authenticator') ||
        html.includes('verify your identity');

    const hasPasswordInput = /type=["']password["']/i.test(html);
    const hasLoginAction = /\b(sign in|log in)\b/i.test(html);
    const loginWall =
        /\/(login|signin|auth)(?:[/?#]|$)/i.test(url) ||
        (hasPasswordInput && hasLoginAction);

    const antiBot =
        html.includes('checking your browser') ||
        html.includes('just a moment...') ||
        html.includes('datadome') ||
        html.includes('perimeterx') ||
        html.includes('verify you are human') ||
        /\bverify\b/i.test(html);

    const blocked = Boolean(captcha || otp || twoFactor || loginWall || antiBot);
    const reasons = [];
    if (captcha) reasons.push('CAPTCHA detected');
    if (otp) reasons.push('OTP/verification code detected');
    if (twoFactor) reasons.push('Two-factor authentication detected');
    if (loginWall) reasons.push('Login wall detected');
    if (antiBot) reasons.push('Anti-bot or human verification challenge detected');

    return {
        blocked,
        blockers: {
            captcha,
            otp,
            loginWall,
            twoFactor,
            antiBot
        },
        ...(reasons.length > 0 ? { detail: reasons.join('; ') } : {})
    };
}

module.exports = { detectSafetyBlockers };
