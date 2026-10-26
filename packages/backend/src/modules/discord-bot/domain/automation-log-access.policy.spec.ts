import { canReadAutomationLogsViaBot } from './automation-log-access.policy';

describe('canReadAutomationLogsViaBot', () => {
  it.each(['ADMIN', 'ANALYST'])('permite o papel %s', (role) => {
    expect(canReadAutomationLogsViaBot(role)).toBe(true);
  });

  it.each(['USER', 'SUPPORT', ''])('nega o papel %s', (role) => {
    expect(canReadAutomationLogsViaBot(role)).toBe(false);
  });
});
