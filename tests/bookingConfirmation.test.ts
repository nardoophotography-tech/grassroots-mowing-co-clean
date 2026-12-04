import { describe, expect, it } from 'vitest';
import { receiptResult, validBookingMobile } from '@/utils/bookingIntake';

describe('public intake contact and receipts', () => {
  it.each(['0400 000 000', '+61 400 000 000', '0500 000 000'])('accepts a formatted Australian mobile: %s', phone => {
    expect(validBookingMobile(phone)).toBe(true);
  });
  it.each(['abcdefgh', '0400 000 x00', '0400', '0270000000', '++61400000000', '04000000000'])('rejects an invalid mobile: %s', phone => {
    expect(validBookingMobile(phone)).toBe(false);
  });
  it('reports unknown when a booking cannot be read or has no proven receipt', () => {
    expect(receiptResult({jobId:'123',invoiceId:null})).toBe('unknown');
    expect(receiptResult({jobId:'123',invoiceId:null,acknowledged:{id:'wrong',kind:'booking'}})).toBe('unknown');
    expect(receiptResult({jobId:null,invoiceId:'456'})).toBe('unknown');
  });
  it('recognises a write acknowledged by the current booking flow only for its own ID', () => {
    expect(receiptResult({jobId:'123',invoiceId:null,acknowledged:{id:'123',kind:'booking'}})).toBe('booking');
    expect(receiptResult({jobId:'123',invoiceId:null,acknowledged:{id:'123',kind:'quote'}})).toBe('quote');
  });
  it('prefers the saved status over local acknowledgement', () => {
    expect(receiptResult({jobId:'123',invoiceId:null,acknowledged:{id:'123',kind:'booking'},record:{status:'cancelled',scheduledDate:100}})).toBe('unknown');
    expect(receiptResult({jobId:'123',invoiceId:null,record:{status:'quoted',scheduledDate:0,source:'website_quote_request'}})).toBe('quote');
    expect(receiptResult({jobId:'123',invoiceId:null,record:{status:'scheduled',scheduledDate:100}})).toBe('booking');
  });
  it('does not label an invoice as a booked time', () => {
    expect(receiptResult({jobId:null,invoiceId:'456',record:{status:'unpaid'}})).toBe('invoice');
  });
});
