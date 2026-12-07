import nodemailer from 'nodemailer';
import type { SmtpTransport } from './smtp.provider';

export interface SmtpConnectionConfig {
  host: string;
  port: number;
  /** true = TLS from the first byte (port 465). false = plain connect, then upgrade with STARTTLS (port 587). */
  secure: boolean;
  user: string;
  pass: string;
}

/** The only file that touches Nodemailer. */
export function createNodemailerTransport(config: SmtpConnectionConfig): SmtpTransport {
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    // When not already on TLS, refuse to continue without STARTTLS so the password is never sent in clear text.
    requireTLS: !config.secure,
    auth: { user: config.user, pass: config.pass },
    // Bounded waits: a firewalled or unreachable SMTP host must not hang the visitor's request.
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 15_000,
  });
  return {
    sendMail: (options) => transporter.sendMail(options),
    verify: () => transporter.verify(),
  };
}
