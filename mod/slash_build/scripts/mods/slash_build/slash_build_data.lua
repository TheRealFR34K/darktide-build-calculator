local mod = get_mod("slash_build")

local function key(id)
	return {
		setting_id = id,
		type = "keybind",
		default_value = {},
		keybind_global = true,
		keybind_trigger = "pressed",
		keybind_type = "function_call",
		function_name = id,
	}
end

return {
	name = mod:localize("mod_name"),
	description = mod:localize("mod_description"),
	is_togglable = true,
	options = {
		widgets = {
			key("export_own_key"),
			key("export_them_key"),
		},
	},
}
