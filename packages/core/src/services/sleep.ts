// INFO: the wait of the services' timed retries, over setTimeout.
export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));
