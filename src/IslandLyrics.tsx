import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { motion } from 'framer-motion';
import { lineAt, lineProgress, type LyricLine } from './lyrics';

type LyricsProps = {
  lines: LyricLine[];
  time: number;
  duration: number;
  title: string;
  audioRef: RefObject<HTMLAudioElement | null>;
};

export function IslandLyrics({ lines, time, duration, title, audioRef }: LyricsProps) {
  const reel = useRef<HTMLSpanElement>(null);
  const [index, setIndex] = useState(() => lineAt(lines, time));

  // The player's timeupdate event is too coarse for the highlight. Only re-render
  // the carousel at a line boundary; animate the fill from the media clock.
  useLayoutEffect(() => {
    const audio = audioRef.current;
    let frame = 0;
    const paint = () => {
      const seconds = audio?.currentTime ?? time;
      const current = lineAt(lines, seconds);
      if (current !== index) {
        setIndex(current);
        return;
      }
      const progress = lineProgress(lines, index, seconds, duration);
      reel.current?.style.setProperty('--progress', String(progress));
      if (audio && !audio.paused && !audio.ended) frame = requestAnimationFrame(paint);
    };
    const sync = () => { cancelAnimationFrame(frame); paint(); };
    const events = ['playing', 'pause', 'seeked'];
    events.forEach(event => audio?.addEventListener(event, sync));
    paint();
    return () => {
      cancelAnimationFrame(frame);
      events.forEach(event => audio?.removeEventListener(event, sync));
    };
  }, [audioRef, lines, time, duration, index]);

  return (
    <span ref={reel} className="lyric-reel" title={lines[index]?.text || title}>
      {[-2, -1, 0, 1, 2].map(position => {
        const n = index + position;
        if (n < -1 || n >= lines.length) return null;
        const text = n === -1 ? title : lines[n].text || '•  •  •';
        return (
          <motion.span key={n} className="lyric-line" data-past={position < 0} aria-hidden={position !== 0} aria-current={position === 0}
            initial={false}
            animate={{ y: position * 17, opacity: position === 0 ? 1 : Math.abs(position) === 1 ? 0.52 : 0, scale: position === 0 ? 1 : 0.84 }}
            transition={{ duration: 0.4, ease: [0.22, 0.72, 0.23, 1] }}>
            <span>{text}</span>
          </motion.span>
        );
      })}
    </span>
  );
}
