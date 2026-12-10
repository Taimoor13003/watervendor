// Sending a bill by email works like WhatsApp: the app fills in a new email
// (customer's address, subject, the bill message with its PDF link) and the
// client presses Send in Outlook. Nothing is sent from our server.

/** One address or several separated by commas or semicolons, all well formed. */
export const isEmailList = (value: string) => {
  const addresses = value
    .split(/[;,]/)
    .map(address => address.trim())
    .filter(Boolean)

  return addresses.length > 0 && addresses.every(address => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))
}

// Outlook takes several recipients separated by ";" in its own link and ","
// in a mailto: link.
const recipients = (value: string, separator: string) =>
  value
    .split(/[;,]/)
    .map(address => address.trim())
    .filter(Boolean)
    .join(separator)

/** Opens the computer's email program (Outlook on the office PC). Line breaks
 *  must be %0D%0A, which encodeURIComponent gives for "\r\n". */
export const buildMailtoLink = (to: string, subject: string, body: string) =>
  `mailto:${recipients(to, ',')
    .split(',')
    .map(encodeURIComponent)
    .join(',')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}`

/** Outlook on the web for a personal Microsoft account (hotmail.com,
 *  outlook.com, live.com), which is what Rivielle sends from. The office.com
 *  address is only for work accounts: a hotmail account lands on its inbox
 *  there and the new email is lost. */
export const buildOutlookWebLink = (to: string, subject: string, body: string) =>
  `https://outlook.live.com/mail/0/deeplink/compose?to=${encodeURIComponent(
    recipients(to, ';')
  )}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
