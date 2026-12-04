import type { BookingSettings } from '../types';

export const DEFAULT_BOOKING_SETTINGS: BookingSettings = {
  bookingIntakeOpenDate: '2026-06-26',
  firstAvailableServiceDate: '2026-06-29',
  maxBookingsPerDay: 6,
  workingDays: {
    monday: true,
    tuesday: true,
    wednesday: true,
    thursday: true,
    friday: true,
    saturday: false,
    sunday: false,
  },
  timeSlots: [
    { id: 'morning', label: 'Morning Run', time: '08:00', enabled: true, maxBookings: 3 },
    { id: 'afternoon', label: 'Afternoon Run', time: '13:00', enabled: true, maxBookings: 3 },
  ],
  blockedDates: [],
  blockedSlots: [],
};
