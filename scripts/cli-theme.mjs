export const theme = {
  violet: '\u001b[38;2;161;138;255m',
  violetStrong: '\u001b[38;2;179;159;255m',
  text: '\u001b[38;2;228;228;233m',
  muted: '\u001b[38;2;146;147;158m',
  green: '\u001b[38;2;117;216;165m',
  yellow: '\u001b[38;2;226;190;132m',
  red: '\u001b[38;2;235;130;145m',
  reset: '\u001b[0m',
};

export function color(value, ansi) {
  return process.env.NO_COLOR ? value : ansi + value + theme.reset;
}

export function printBanner(readBanner, columns) {
  if (columns >= 100) {
    const lines = readBanner.trimEnd().split('\n');
    console.log(lines.map(line => color(line, theme.violet)).join('\n'));
  } else {
    console.log(color('  +======================================+', theme.violet));
    console.log(color('  |           DEEP SKILLS                |', theme.violetStrong));
    console.log(color('  +======================================+', theme.violet));
  }
}
