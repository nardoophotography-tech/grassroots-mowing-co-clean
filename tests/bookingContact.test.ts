import { describe, expect, it } from 'vitest';
import { BOOKING_CONTACT } from '../src/utils/bookingContact';

describe('manual GrassRoots contact', () => {
  it('uses the approved phone and keyword for direct calls and texts', () => {
    expect(BOOKING_CONTACT.displayPhone).toBe('0404 231 448');
    expect(BOOKING_CONTACT.keyword).toBe('MOW');
    expect(BOOKING_CONTACT.textHref).toBe('sms:+61404231448');
    expect(BOOKING_CONTACT.callHref).toBe('tel:+61404231448');
  });
});
