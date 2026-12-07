import React from 'react';
import {
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Sun,
} from 'lucide-react';

export function getWeatherInfo(code: number): {
  label: string;
  Icon: React.FC<{className?: string}>;
  tone: string;
} {
  if (code === 0) {
    return {label: 'Nắng ráo', Icon: Sun, tone: 'text-[#C2A227] dark:text-[#E2C856]'};
  }
  if (code <= 3) {
    return {label: 'Có mây', Icon: CloudSun, tone: 'text-[#C2A227] dark:text-[#E2C856]'};
  }
  if (code <= 48) {
    return {label: 'Sương mù', Icon: CloudFog, tone: 'text-[#5A685E] dark:text-[#8FA195]'};
  }
  if (code <= 57) {
    return {label: 'Mưa phùn', Icon: CloudDrizzle, tone: 'text-[#246380] dark:text-[#65B4D4]'};
  }
  if (code <= 67) {
    return {label: 'Mưa vừa', Icon: CloudRain, tone: 'text-[#246380] dark:text-[#65B4D4]'};
  }
  if (code <= 82) {
    return {label: 'Mưa rào', Icon: CloudDrizzle, tone: 'text-[#246380] dark:text-[#65B4D4]'};
  }
  return {label: 'Dông bão', Icon: CloudLightning, tone: 'text-[#B4531F] dark:text-[#EB8B56]'};
}
