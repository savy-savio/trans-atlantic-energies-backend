import { z } from 'zod';

export type EmailProviderName = 'smtp' | 'resend' | 'console';

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  isProduction: boolean;
  port: number;
  mongoUri: string;
  /** Normalised origins allowed by CORS, e.g. ["https://www.example.com"]. */
  frontendOrigins: string[];
  email: {
    provider: EmailProviderName;
    /** Present when provider is "smtp". The password lives only here and in the SMTP transport. */
    smtp?: { host: string; port: number; secure: boolean; user: string; pass: string };
    resendApiKey?: string;
    /** Sender, e.g. "Trans-Atlantic Energies Ltd <info@your-domain.com>". */
    from: string;
    /** One or more recipients of enquiry notifications. */
    to: string[];
    timeZone: string;
    brand: { companyName: string; websiteUrl?: string; logoUrl?: string };
  };
  rateLimit: { windowMs: number; max: number };
  trustProxy: number;
}

const ADDRESS = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
// "Display Name <address>" or a bare address.
const SENDER = /^(?:[^<>\r\n]+<[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+>|[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+)$/;

const emptyToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const optional = <T extends z.ZodTypeAny>(schema: T) => z.preprocess(emptyToUndefined, schema);

const splitList = (value: string): string[] =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone });
    return true;
  } catch {
    return false;
  }
}

function toOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

const rawSchema = z.object({
  NODE_ENV: optional(z.enum(['development', 'test', 'production']).default('development')),
  PORT: optional(z.coerce.number().int().min(1).max(65535).default(5000)),
  MONGODB_URI: z
    .string({ required_error: 'is required' })
    .trim()
    .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
  FRONTEND_URL: z.string({ required_error: 'is required' }).trim().min(1, 'is required'),
  EMAIL_PROVIDER: optional(z.enum(['smtp', 'resend', 'console']).optional()),
  // SMTP (Zoho Mail)
  SMTP_HOST: optional(z.string().trim().optional()),
  SMTP_PORT: optional(z.coerce.number().int().min(1).max(65535).default(465)),
  SMTP_SECURE: optional(z.enum(['true', 'false']).optional()),
  SMTP_USER: optional(z.string().trim().optional()),
  SMTP_PASS: optional(z.string().optional()), // not trimmed: passwords are taken literally
  // Resend (alternative provider)
  RESEND_API_KEY: optional(z.string().trim().optional()),
  EMAIL_FROM: z
    .string({ required_error: 'is required' })
    .trim()
    .regex(SENDER, 'must be an address or "Display Name <address@domain.com>"'),
  CONTACT_EMAIL: z.string({ required_error: 'is required' }).trim().min(1, 'is required'),
  COMPANY_NAME: optional(z.string().trim().min(1).max(100).default('Trans-Atlantic Energies Ltd')),
  EMAIL_LOGO_URL: optional(z.string().trim().optional()),
  EMAIL_TIMEZONE: optional(z.string().trim().default('Africa/Lagos')),
  RATE_LIMIT_MAX: optional(z.coerce.number().int().min(1).default(5)),
  RATE_LIMIT_WINDOW_MINUTES: optional(z.coerce.number().positive().default(15)),
  TRUST_PROXY: optional(z.coerce.number().int().min(0).default(0)),
});

type RawEnv = z.output<typeof rawSchema>;

function resolveProvider(env: RawEnv): EmailProviderName {
  return env.EMAIL_PROVIDER ?? (env.NODE_ENV === 'production' ? 'resend' : 'console');
}

export const envSchema = rawSchema
  .superRefine((env, ctx) => {
    const fail = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });

    const provider = resolveProvider(env);
    if (provider === 'console' && env.NODE_ENV === 'production') {
      fail('EMAIL_PROVIDER', 'the "console" provider sends nothing, so it cannot be used in production. Use "resend".');
    }

    if (provider === 'smtp') {
      const hint = 'is required when EMAIL_PROVIDER is "smtp" (use EMAIL_PROVIDER=console for local development without SMTP)';
      if (!env.SMTP_HOST) fail('SMTP_HOST', hint);
      if (!env.SMTP_USER) fail('SMTP_USER', hint);
      else if (!ADDRESS.test(env.SMTP_USER)) fail('SMTP_USER', 'must be the full mailbox address, e.g. info@your-domain.com');
      if (!env.SMTP_PASS) fail('SMTP_PASS', hint);
    }

    if (provider === 'resend' && !env.RESEND_API_KEY?.startsWith('re_')) {
      fail('RESEND_API_KEY', 'must be a real Resend API key (starts with "re_") when EMAIL_PROVIDER is "resend"');
    }

    const recipients = splitList(env.CONTACT_EMAIL);
    if (recipients.length === 0 || recipients.some((address) => !ADDRESS.test(address))) {
      fail('CONTACT_EMAIL', 'must be one or more valid email addresses separated by commas');
    }

    const origins = splitList(env.FRONTEND_URL);
    if (origins.length === 0 || origins.some((origin) => toOrigin(origin) === null)) {
      fail('FRONTEND_URL', 'must be one or more http(s) URLs separated by commas, e.g. https://www.example.com');
    }

    if (!isValidTimeZone(env.EMAIL_TIMEZONE)) {
      fail('EMAIL_TIMEZONE', 'must be a valid IANA time zone such as Africa/Lagos');
    }

    if (env.EMAIL_LOGO_URL && !/^https:\/\/\S+$/.test(env.EMAIL_LOGO_URL)) {
      fail('EMAIL_LOGO_URL', 'must be an absolute https:// URL (email clients cannot load local files)');
    }
  })
  .transform((env): AppConfig => {
    const provider = resolveProvider(env);
    const origins = splitList(env.FRONTEND_URL).map((origin) => toOrigin(origin) as string);
    return {
      nodeEnv: env.NODE_ENV,
      isProduction: env.NODE_ENV === 'production',
      port: env.PORT,
      mongoUri: env.MONGODB_URI,
      frontendOrigins: origins,
      email: {
        provider,
        smtp:
          provider === 'smtp'
            ? {
                host: env.SMTP_HOST as string,
                port: env.SMTP_PORT,
                // Port 465 is implicit TLS; anything else (587) upgrades with STARTTLS.
                secure: env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : env.SMTP_PORT === 465,
                user: env.SMTP_USER as string,
                pass: env.SMTP_PASS as string,
              }
            : undefined,
        resendApiKey: env.RESEND_API_KEY,
        from: env.EMAIL_FROM,
        to: splitList(env.CONTACT_EMAIL),
        timeZone: env.EMAIL_TIMEZONE,
        brand: {
          companyName: env.COMPANY_NAME,
          // Shown in email footers only when the website is public (https).
          websiteUrl: origins.find((origin) => origin.startsWith('https://')),
          logoUrl: env.EMAIL_LOGO_URL,
        },
      },
      rateLimit: { windowMs: Math.round(env.RATE_LIMIT_WINDOW_MINUTES * 60_000), max: env.RATE_LIMIT_MAX },
      trustProxy: env.TRUST_PROXY,
    };
  });

/** Validates an environment object. Error text names the variables but never echoes their values (they may be secrets). */
export function parseEnv(source: Record<string, string | undefined>): AppConfig {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((issue) => `  - ${issue.path.join('.') || 'environment'}: ${issue.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return result.data;
}
