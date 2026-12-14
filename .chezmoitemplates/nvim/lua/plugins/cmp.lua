return {
  ---@module 'blink.cmp'
  {
    'saghen/blink.cmp',
    event = { 'InsertEnter', 'CmdlineEnter' },
    dependencies = {
      'saghen/blink.lib',
      'rafamadriz/friendly-snippets',
      'moyiz/blink-emoji.nvim',
    },
    -- HACK: blink-emoji still requires blink.cmp v1's `blink.cmp.lib.async`
    -- (`async.task.empty()`/`on_completion`), which v2 replaced with
    -- `blink.lib.task` (`resolve`/`on_resolve`). Alias the old names onto
    -- the new module until blink-emoji migrates upstream, then drop this.
    init = function()
      package.loaded['blink.cmp.lib.async'] = (function()
        local task = require 'blink.lib.task'
        task.empty = task.resolve
        task.on_completion = task.on_resolve
        task.on_failure = task.on_reject
        task.task = task
        return task
      end)()
    end,
    build = function()
      ---@diagnostic disable-next-line: undefined-field
      require('blink.cmp').build():pwait()
    end,
    opts_extend = { 'sources.default' },
    ---@type blink.cmp.Config
    opts = {
      fuzzy = { implementation = 'rust' },
      appearance = { nerd_font_variant = 'mono' },
      cmdline = {
        completion = {
          menu = {
            auto_show = function(_)
              return vim.fn.getcmdtype() == ':'
            end,
          },
        },
        keymap = { preset = 'inherit' },
      },
      completion = {
        accept = { auto_brackets = { enabled = true } },
        ---@diagnostic disable-next-line: missing-fields
        menu = { draw = { treesitter = { 'lsp' } } },
        documentation = {
          auto_show = true,
          auto_show_delay_ms = 200,
        },
        ghost_text = { enabled = true },
        trigger = {
          prefetch_on_insert = false,
          show_in_snippet = false,
        },
      },
      signature = { enabled = true },
      sources = {
        default = { 'lsp', 'path', 'snippets', 'buffer' },
        per_filetype = {
          lua = { inherit_defaults = true, 'lazydev' },
          markdown = { inherit_defaults = true, 'emoji' },
          sql = { inherit_defaults = true, 'dadbod' },
          minifiles = { 'path', 'buffer' },
        },
        providers = {
          dadbod = { name = 'Dadbod', module = 'vim_dadbod_completion.blink', score_offset = 3 },
          emoji = { name = 'Emoji', module = 'blink-emoji', score_offset = 3 },
          lazydev = { name = 'LazyDev', module = 'lazydev.integrations.blink', score_offset = 100 },
        },
      },
      keymap = {
        preset = 'super-tab',
        ['<Tab>'] = {
          function(cmp)
            if cmp.snippet_active() then
              return cmp.accept()
            else
              return cmp.select_and_accept()
            end
          end,
          'snippet_forward',
          'fallback',
        },
        ['<S-Tab>'] = { 'snippet_backward', 'fallback' },
      },
    },
  },
}
-- vim: ts=2 sts=2 sw=2 et
