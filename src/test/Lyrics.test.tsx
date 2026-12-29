import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { IslandLyrics } from '../IslandLyrics';
import { lineAt, lineProgress, parseLrc } from '../lyrics';

const sample = '[ar:Test]\r\n[00:04.250]Вторая строка\r\n[00:01.5][00:08.00]Первая строка\n[00:06]';
const lines = parseLrc(sample);

afterEach(cleanup);

describe('Текст в островке', () => {
  it('sorts repeated timestamps, preserves breaks and applies the LRC offset', () => {
    expect(lines.map(line => line.ms)).toEqual([1500, 4250, 6000, 8000]);
    expect(lines[2].text).toBe('');
    expect(lines[3].text).toBe(lines[0].text);
    expect(parseLrc('[offset:+100]\n[00:01.20]<00:01.20>Тест')).toEqual([{ ms: 1100, text: 'Тест' }]);
    expect(parseLrc('Нет таймкодов\n[00:01]\n[00:72]Ошибка')).toEqual([]);
    expect(lineAt(lines, 1.499)).toBe(-1);
    expect(lineAt(lines, 1.5)).toBe(0);
  });

  it('begins white, highlights progressively and finishes before the next line', () => {
    expect(lineProgress(lines, -1, 0, 10)).toBe(0);
    expect(lineProgress(lines, 0, 1.5, 10)).toBe(0);
    expect(lineProgress(lines, 0, 2.9, 10)).toBeCloseTo(0.52, 1);
    expect(lineProgress(lines, 0, 4.2, 10)).toBe(1);
    expect(lineProgress(lines, 1, 4.25, 10)).toBe(0);
    expect(lineProgress(lines, 2, 7, 10)).toBe(0);
    expect(lineProgress(lines, 3, 9, 10)).toBe(0.5);
    expect(lineProgress(lines, 3, 12, 0)).toBe(1);
  });

  it('moves the active line on forward and backward seeks', () => {
    const audioRef = { current: null };
    const frame = (time: number) => <IslandLyrics lines={lines} audioRef={audioRef} duration={10} time={time} title="Тест" />;
    const { container, rerender } = render(frame(0));
    const active = () => container.querySelector('[aria-current=true]')?.textContent;
    expect(active()).toBe('Тест');
    rerender(frame(4.25));
    expect(active()).toBe('Вторая строка');
    rerender(frame(2));
    expect(active()).toBe('Первая строка');
    const fill = () => Number(container.querySelector<HTMLElement>('.lyric-reel')?.style.getPropertyValue('--progress'));
    expect(fill()).toBeGreaterThan(0);
    rerender(frame(1.5));
    expect(fill()).toBe(0);
    rerender(frame(6.5));
    expect(active()).toBe('•  •  •');
  });
});
