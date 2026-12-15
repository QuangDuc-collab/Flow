import type { RefObject } from 'react';
import type { PlayerEvent, PlayerHandle } from '../components/YouTubePlayer';
import type { DayProgress, Lesson, Segment } from '../types';

export interface StepProps {
  lesson: Lesson | null;
  segment: Segment | null;
  player: RefObject<PlayerHandle | null>;
  time: number;
  playing: boolean;
  lastEvent: { type: PlayerEvent; n: number } | null;
  mode: DayProgress['mode'];
  timeUp: boolean;
  onDone: () => void;
  showPlayer: (visible: boolean) => void;
}
