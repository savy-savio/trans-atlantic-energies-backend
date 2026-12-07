import { createEmailTools } from './emailTools';
import { MongoEnquiryRepository } from './services/enquiry.repository';
import { EnquiryService } from './services/enquiry.service';

/** Wires the concrete pieces together. Used by the server and by the retry script. */
export function createEnquiryService(): { service: EnquiryService; emailProvider: string } {
  const { provider, notifier } = createEmailTools();
  return { service: new EnquiryService(new MongoEnquiryRepository(), notifier), emailProvider: provider.name };
}
