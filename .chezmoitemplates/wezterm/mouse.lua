local wezterm = require 'wezterm' --[[@as Wezterm]]
local keys = require 'keys'

local M = {}

function M.apply_to_config(config)
  config.bypass_mouse_reporting_modifiers = keys.mod
  config.mouse_bindings = {
    -- Don't open links without modifier
    {
      event = { Up = { streak = 1, button = 'Left' } },
      action = wezterm.action.CompleteSelection 'ClipboardAndPrimarySelection',
    },
    {
      event = { Up = { streak = 1, button = 'Left' } },
      action = wezterm.action.CompleteSelectionOrOpenLinkAtMouseCursor 'ClipboardAndPrimarySelection',
    },
  }
end

return M
