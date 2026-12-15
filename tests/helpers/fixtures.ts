/** Test-only credentials for the disposable test database. Never used outside tests. */
export const TEST_OWNER = {
  email: "owner@vantage.test",
  password: "correct horse battery staple",
  accountLabel: "Everyday account",
  currencyCode: "ZAR",
} as const;

export const BASE_URL = "http://127.0.0.1:4311";
