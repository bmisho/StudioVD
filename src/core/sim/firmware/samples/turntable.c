/*
 * The program of the example "A stepper turns a turntable" and of the stepper tests, by StudioVD,
 * written against avr-libc alone (no Arduino core), so nothing here is LGPL.
 *
 * For a driver at 16 microsteps on a 200 step motor, wired like a CNC shield (STEP on D2, DIR on
 * D5, EN on D8, low to run): half a turn forward in half a second, a rest of a quarter second,
 * half a turn back, a rest, and so on. Reversals fall anywhere, never on a step of the simulation.
 *
 *   avr-gcc -mmcu=atmega328p -DF_CPU=16000000UL -Os -o turntable.elf turntable.c
 *   avr-objcopy -O ihex -R .eeprom turntable.elf turntable.hex
 */
#include <avr/io.h>
#include <util/delay.h>

int main(void) {
  DDRD = (1 << PD2) | (1 << PD5);
  DDRB = 1 << PB0;
  PORTB = 0;
  for (;;) {
    PORTD ^= 1 << PD5; /* the first way is forward */
    _delay_us(5);
    for (uint16_t i = 0; i < 1600; i++) {
      PORTD |= 1 << PD2;
      _delay_us(5);
      PORTD &= ~(1 << PD2);
      _delay_us(306.5);
    }
    _delay_ms(250);
  }
}
