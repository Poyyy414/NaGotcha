import { createHmac, randomInt } from 'node:crypto'

const otpHashSecret = process.env.OTP_HASH_SECRET

if (!otpHashSecret || Buffer.byteLength(otpHashSecret) < 32) {
  throw new Error('OTP_HASH_SECRET must be set to a random value of at least 32 bytes')
}

export function generateOtp() {
  return randomInt(0, 1_000_000).toString().padStart(6, '0')
}

export function hashOtp(code) {
  return createHmac('sha256', otpHashSecret).update(`otp:${code}`).digest('hex')
}

export function hashIp(ip) {
  return createHmac('sha256', otpHashSecret).update(`ip:${ip || 'unknown'}`).digest('hex')
}

export async function sendOtpEmail(email, code, purpose) {
  const apiKey = process.env.BREVO_API_KEY?.trim()
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim().toLowerCase()

  if (!apiKey || !senderEmail) {
    throw new Error(
      'Brevo is not configured. Set BREVO_API_KEY and BREVO_SENDER_EMAIL.',
    )
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
    throw new Error('BREVO_SENDER_EMAIL must be a valid verified sender address.')
  }

  const verification = purpose === 'signup'
  const action = verification ? 'verify your NaGotcha! email' : 'reset your NaGotcha! password'
  const subject = verification ? 'Your NaGotcha! verification code' : 'Your NaGotcha! password reset code'
  const textContent = `Use this code to ${action}: ${code}\n\nThis code expires in 10 minutes. If you did not request it, you can ignore this email.`
  const htmlContent = `<div style="font-family:Arial,sans-serif;color:#25342B"><h2 style="color:#07552B">NaGotcha!</h2><p>Use this code to ${action}:</p><p style="font-size:30px;font-weight:bold;letter-spacing:8px;color:#063D22">${code}</p><p>This code expires in 10 minutes. If you did not request it, you can ignore this email.</p></div>`

  let response
  try {
    response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: { email: senderEmail, name: 'NaGotcha!' },
        to: [{ email }],
        subject,
        textContent,
        htmlContent,
      }),
      signal: AbortSignal.timeout(10_000),
    })
  } catch (error) {
    const reason = error instanceof Error ? error.name : 'UnknownError'
    console.error(`Brevo email request failed before a response was received (${reason}).`)
    throw new Error('The email could not be sent. Please try again later.')
  }

  if (!response.ok) {
    let providerCode = 'unknown'
    let providerMessage = 'No error details returned.'
    try {
      const result = await response.json()
      if (typeof result?.code === 'string') providerCode = result.code.slice(0, 80)
      if (typeof result?.message === 'string') {
        providerMessage = result.message.replace(/[\r\n\t]/g, ' ').slice(0, 300)
      }
    } catch {
      providerMessage = 'Brevo returned an unreadable error response.'
    }
    console.error(
      `Brevo email request failed with status ${response.status} (${providerCode}): ${providerMessage}`,
    )
    if (response.status === 401) {
      console.error('Brevo rejected BREVO_API_KEY. Replace the revoked, invalid, or non-API key in the deployment environment, then restart/redeploy.')
    } else if (response.status === 403) {
      console.error('Brevo denied the request. Check the verified sender, account activation, and Authorized IPs settings.')
    } else if (response.status === 429) {
      console.error('Brevo rate or sending limits were reached. Check the transactional email quota before retrying.')
    }
    throw new Error('The email could not be sent. Please try again later.')
  }
}
