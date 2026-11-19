import { useEffect, useState } from 'react';
import { useAdmin } from './AdminContext';

const NAMES = {
  series1: '--chart-1',
  series2: '--chart-2',
  series3: '--chart-3',
  series8: '--chart-8',
  grid: '--chart-grid',
  axis: '--chart-axis',
  text: '--text',
  text2: '--text-2',
  text3: '--text-3',
  surface: '--surface-1',
  accent: '--accent',
};

function read() {
  const styles = getComputedStyle(document.documentElement);
  return Object.fromEntries(Object.entries(NAMES).map(([key, name]) => [key, styles.getPropertyValue(name).trim()]));
}

// SVG chart libraries need concrete colours; re-read the tokens after every theme or accent change.
export function useChartTokens() {
  const { theme, branding } = useAdmin();
  const [tokens, setTokens] = useState(read);
  useEffect(() => {
    setTokens(read());
  }, [theme, branding]);
  return tokens;
}
