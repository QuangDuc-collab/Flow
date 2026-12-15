/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  name: 'Flow20Widget',
  displayName: 'Flow20',
  deploymentTarget: '17.0',
  bundleIdentifier: '.widget',
  frameworks: ['SwiftUI', 'WidgetKit'],
  colors: {
    $accent: '#4C8DFF',
    $widgetBackground: '#05060A',
  },
  entitlements: {
    'com.apple.security.application-groups':
      config.ios?.entitlements?.['com.apple.security.application-groups'] ?? ['group.com.flow20.app'],
  },
});
