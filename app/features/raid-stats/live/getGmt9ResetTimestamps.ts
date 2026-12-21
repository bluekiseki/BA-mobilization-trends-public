export const getGmt9ResetTimestamps = (startTime: number, endTime: number) => {
  const resets: number[] = [];
  const oneHour = 60 * 60 * 1000;
  let current = new Date(startTime);
  while (current.getTime() <= endTime) {
    const gmt9Hour = (current.getUTCHours() + 9) % 24;
    if (gmt9Hour === 4) {
      current.setUTCMinutes(0, 0, 0);
      resets.push(current.getTime());
      current = new Date(current.getTime() + 23 * oneHour);
    }
    current = new Date(current.getTime() + oneHour);
  }
  return resets;
};
