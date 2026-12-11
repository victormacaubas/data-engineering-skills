declare module 'claude-code' {
  interface PluginState {
    'comment-guard': {
      allowComments: boolean
      failOpenShown: boolean
    }
  }
}
