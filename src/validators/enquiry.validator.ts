import { z } from 'zod';
import { cleanMultiLine, cleanSingleLine } from '../utils/sanitize';

// Same pattern the website form uses, so the two never disagree.
const PHONE = /^[+()\d][\d\s()+-]{6,19}$/;

interface TextOptions {
  min?: number;
  max: number;
  multiline?: boolean;
}

/** Required text field: sanitised first, then length-checked. */
function text(label: string, { min = 1, max, multiline = false }: TextOptions) {
  const clean = multiline ? cleanMultiLine : cleanSingleLine;
  return z
    .string({ required_error: `${label} is required.`, invalid_type_error: `${label} must be text.` })
    .transform(clean)
    .pipe(
      z
        .string()
        .min(min, min > 1 ? `${label} must be at least ${min} characters.` : `${label} is required.`)
        .max(max, `${label} must be at most ${max} characters.`),
    );
}

/** Optional field: missing, null, empty or whitespace-only all mean "not provided". */
function optionalField<T extends z.ZodTypeAny>(inner: T) {
  return z.preprocess(
    (value) => (value === null || (typeof value === 'string' && cleanSingleLine(value) === '') ? undefined : value),
    inner.optional(),
  );
}

const email = z
  .string({ required_error: 'Email address is required.', invalid_type_error: 'Email address must be text.' })
  .transform((value) => cleanSingleLine(value).toLowerCase())
  .pipe(
    z
      .string()
      .min(1, 'Email address is required.')
      .max(254, 'Email address is too long.')
      .email('Please enter a valid email address.'),
  );

export const createEnquirySchema = z.object({
  fullName: text('Full name', { min: 2, max: 100 }),
  email,
  phone: optionalField(
    text('Phone number', { max: 20 }).pipe(z.string().regex(PHONE, 'Please enter a valid phone number.')),
  ),
  companyName: optionalField(text('Company name', { max: 150 })),
  subject: text('Subject', { min: 3, max: 150 }),
  message: text('Message', { min: 10, max: 5000, multiline: true }),
  // Honeypot: real visitors never see or fill this. Bots often do.
  website: z.string().max(500).optional(),
});

export type EnquirySubmission = z.output<typeof createEnquirySchema>;
