// Copy to config.js, or run aws/setup.sh to write it. Without config.js the game runs in local mode:
// host and players must be tabs in the same browser.
window.QUIZ_CONFIG = {
  httpDomain: 'YOUR_API.appsync-api.eu-west-2.amazonaws.com',
  realtimeDomain: 'YOUR_API.appsync-realtime-api.eu-west-2.amazonaws.com',
  apiKey: 'YOUR_API_KEY',
  namespace: 'quiz',
};
