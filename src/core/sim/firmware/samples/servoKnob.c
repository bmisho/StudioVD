/*
 * The program of the example "An Arduino program moves an arm" and of the firmware tests, by
 * StudioVD, written against avr-libc alone (no Arduino core), so nothing here is LGPL.
 *
 * A knob on A0 turns a servo on D9, a button from D2 to ground lights an LED on D13, D5 is a
 * quarter-duty PWM, D7 goes on and off every half second, and the knob's reading goes out on
 * the serial port ten times a second.
 *
 *   avr-gcc -mmcu=atmega328p -DF_CPU=16000000UL -Os -o servoKnob.elf servoKnob.c
 *   avr-objcopy -O ihex -R .eeprom servoKnob.elf servoKnob.hex
 */
#include <avr/interrupt.h>
#include <avr/io.h>
#include <stdlib.h>

static volatile uint32_t milliseconds;

ISR(TIMER2_COMPA_vect) { milliseconds++; }

static uint32_t now(void) {
  cli();
  uint32_t ms = milliseconds;
  sei();
  return ms;
}

static void sendText(const char *text) {
  for (; *text; text++) {
    while (!(UCSR0A & (1 << UDRE0)));
    UDR0 = *text;
  }
}

static uint16_t readKnob(void) {
  ADCSRA |= 1 << ADSC;
  while (ADCSRA & (1 << ADSC));
  return ADC;
}

int main(void) {
  DDRB = (1 << PB1) | (1 << PB5);  /* D9, D13 */
  DDRD = (1 << PD5) | (1 << PD7);  /* D5, D7 */
  PORTD = 1 << PD2;                /* D2: input with its pull-up */

  /* Timer 1: D9 every 20 ms, half a microsecond a count. */
  TCCR1A = (1 << COM1A1) | (1 << WGM11);
  TCCR1B = (1 << WGM13) | (1 << WGM12) | (1 << CS11);
  ICR1 = 39999;
  OCR1A = 3000;
  /* Timer 0: D5 at a quarter duty, 976 Hz. */
  OCR0B = 63;
  TCCR0A = (1 << COM0B1) | (1 << WGM01) | (1 << WGM00);
  TCCR0B = (1 << CS01) | (1 << CS00);
  /* Timer 2: a millisecond. */
  OCR2A = 249;
  TCCR2A = 1 << WGM21;
  TCCR2B = 1 << CS22;
  TIMSK2 = 1 << OCIE2A;

  ADMUX = 1 << REFS0;
  ADCSRA = (1 << ADEN) | (1 << ADPS2) | (1 << ADPS1) | (1 << ADPS0);
  UBRR0 = 8; /* 115200 baud */
  UCSR0B = 1 << TXEN0;
  sei();

  uint32_t said = 0;
  for (;;) {
    uint16_t knob = readKnob();
    OCR1A = 2000 + (uint16_t)(((uint32_t)knob * 2000) / 1023); /* 1 to 2 ms */
    if (PIND & (1 << PD2)) PORTB &= ~(1 << PB5);
    else PORTB |= 1 << PB5;
    uint32_t ms = now();
    if ((ms / 500) & 1) PORTD |= 1 << PD7;
    else PORTD &= ~(1 << PD7);
    if (ms - said >= 100) {
      char digits[6];
      said = ms;
      sendText("knob ");
      sendText(utoa(knob, digits, 10));
      sendText("\r\n");
    }
  }
}
