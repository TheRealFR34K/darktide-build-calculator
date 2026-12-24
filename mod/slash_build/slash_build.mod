return {
	run = function()
		fassert(rawget(_G, "new_mod"), "`slash_build` encountered an error loading the Darktide Mod Framework.")

		new_mod("slash_build", {
			mod_script       = "slash_build/scripts/mods/slash_build/slash_build",
			mod_data         = "slash_build/scripts/mods/slash_build/slash_build_data",
			mod_localization = "slash_build/scripts/mods/slash_build/slash_build_localization",
		})
	end,
	packages = {},
}
