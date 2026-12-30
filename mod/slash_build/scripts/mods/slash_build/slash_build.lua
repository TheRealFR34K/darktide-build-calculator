-- /build <code>  makes a NEW loadout from a calculator code, using gear you own. Free.
-- /build here <code>  puts it in the loadout you have selected instead. Asks first.
-- /build export  copies what you have equipped as a calculator code. Only reads, changes nothing.
-- /build export them | list | <number or name>  copies another player's build (inspected, or here). Also two keybinds.
-- /build yes     buys missing weapons from Brunt's until the dump stat is right, levels mastery with
--                the misses, and does the Hadron work that /build listed.
--                The only thing here that spends, and never more than the quote.
local mod = get_mod("slash_build")

local CraftingSettings = require("scripts/settings/item/crafting_settings")
local Mechanicus = require("scripts/settings/item/crafting_mechanicus_settings")
local ItemSlotSettings = require("scripts/settings/item/item_slot_settings")
local Items = require("scripts/utilities/items")
local MasterItems = require("scripts/backend/master_items")
local Mastery = require("scripts/utilities/mastery")
local PresetSettings = require("scripts/ui/view_elements/view_element_profile_presets/view_element_profile_presets_settings")
local ProfileUtils = require("scripts/utilities/profile_utils")
local Promise = require("scripts/foundation/utilities/promise")
local TalentLayoutParser = require("scripts/ui/views/talent_builder_view/utilities/talent_layout_parser")
local WeaponTemplate = require("scripts/utilities/weapon/weapon_template")

local ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
local EMPTY = "~~~"
local SEEN = CraftingSettings.trait_sticker_book_enum.seen
local CURIO = {
	t = "gadget_innate_toughness_increase",
	s = "gadget_stamina_increase",
	h = "gadget_innate_health_increase",
	w = "gadget_innate_max_wounds_increase",
}
local CURIO_NAME = { t = "toughness", s = "stamina", h = "health", w = "wound" }
local SLOTS = { "slot_primary", "slot_secondary", "slot_attachment_1", "slot_attachment_2", "slot_attachment_3" }
local MAX_STEPS = 16
local MAX_TRIES = 40 -- buys per weapon while hunting for the right dump stat
local BATCH = 20 -- misses to collect before sacrificing or discarding them
local MAX_LEVEL = 380 -- Hadron charges more for stronger weapons, so quote at full power
local LOW_POWER = 280 -- a weak Brunt's weapon, so the mastery quote runs high

local pending, busy

local GREEN, GOLD, RED, CHAT = "110,230,110", "255,200,60", "255,100,90", "255,242,230"
local MONEY = { credits = true, plasteel = true, diamantine = true }
local PHRASES = {
	["Nothing's been spent"] = GREEN,
	["All done"] = GREEN,
	["Not enough"] = RED,
	["Something stopped partway"] = RED,
	["Heads up"] = GOLD,
	["heads up"] = GOLD,
}

local function colored(text, color)
	-- Go back to the chat's own colour after, because a reset would lose it for the rest of the line.
	return string.format("{#color(%s)}%s{#color(%s)}", color, text, CHAT)
end

-- Makes commands, costs and warnings stand out from the rest of the chat.
local function highlight(text)
	text = string.gsub(text, "/build( ?)(%l*)", function (space, word)
		if word == "yes" or word == "here" then
			return colored("/build " .. word, GREEN)
		end

		return colored("/build", GREEN) .. space .. word
	end)
	text = string.gsub(text, "(%d+) (%l+)", function (amount, kind)
		if MONEY[kind] then
			amount = string.gsub(string.reverse(string.gsub(string.reverse(amount), "(%d%d%d)", "%1,")), "^,", "")

			return colored(amount .. " " .. kind, GOLD)
		end
	end)

	for phrase, color in pairs(PHRASES) do
		text = string.gsub(text, phrase, function (found)
			return colored(found, color)
		end)
	end

	return text
end

local function say(text, ...)
	mod:echo("%s", highlight(select("#", ...) > 0 and string.format(text, ...) or text))
end

-- ---------------------------------------------------------------- the code --

-- Must stay identical to H() in the calculator.
local function hash(text, length)
	local h = 0

	for i = 1, #text do
		h = (h * 131 + string.byte(text, i)) % 16777213
	end

	local out = ""

	for _ = 1, length do
		local d = h % 64

		out = out .. string.sub(ABC, d + 1, d + 1)
		h = (h - d) / 64
	end

	return out
end

local function read_tree(layout, text)
	local names = {}

	for i = 1, #layout.nodes do
		names[i] = layout.nodes[i].widget_name
	end

	table.sort(names)

	if string.sub(text, 1, 3) ~= hash(table.concat(names), 3) then
		return nil
	end

	local selected, count = {}, 0

	for i = 0, #names - 1 do
		local at = 4 + math.floor(i / 6)
		local value = (string.find(ABC, string.sub(text, at, at), 1, true) or 1) - 1

		if #text >= at and math.floor(value / 2 ^ (i % 6)) % 2 == 1 then
			selected[names[i + 1]] = { tier = 1, choice = 0 }
			count = count + 1
		end
	end

	return selected, count
end

local function read_gear(text, id_length)
	local gear = { id = string.sub(text, 1, id_length), want = {} }

	for i = id_length + 1, #text, 3 do
		gear.want[#gear.want + 1] = string.sub(text, i, i + 2)
	end

	return gear
end

local function read_code(text)
	local body, check, name = string.match(text or "", "(GUS1%..-)%.!(...)%.?([%w_]*)")

	if not body then
		return nil, "That isn't a build code. Hit Copy code in the calculator, then type /build, a space, and paste it."
	end

	if hash(body, 3) ~= check then
		return nil, "That code is damaged or cut off. Copy it again."
	end

	local p = {}

	for part in string.gmatch(body .. ".", "(.-)%.") do
		p[#p + 1] = part
	end

	return {
		name = string.gsub(name, "_", " "),
		class = p[2],
		tree = p[3],
		stim = p[4],
		weapons = { read_gear(p[5], 4), read_gear(p[6], 4) },
		curios = { read_gear(p[7], 3), read_gear(p[8], 3), read_gear(p[9], 3) },
	}
end

-- The other way round, for /build export. Must stay identical to makeBuildCode() in the calculator
-- (src/logic/build-code.js): same order, same hashes, same letters.
local function hash_or_empty(text)
	return text and text ~= "" and hash(text, 3) or EMPTY
end

-- names: every node in the tree, picked[name] = true for the ones taken. Six talents to a letter.
local function write_tree(names, picked)
	local sorted = {}

	for i = 1, #names do
		sorted[i] = names[i]
	end

	table.sort(sorted)

	local values = {}

	for i = 1, math.ceil(#sorted / 6) do
		values[i] = 0
	end

	for i = 1, #sorted do
		if picked[sorted[i]] then
			local at = math.floor((i - 1) / 6) + 1

			values[at] = values[at] + 2 ^ ((i - 1) % 6)
		end
	end

	local out = hash(table.concat(sorted), 3)

	for i = 1, #values do
		out = out .. string.sub(ABC, values[i] + 1, values[i] + 1)
	end

	return out
end

-- gear: { id = "combataxe_p2_m1", perks = { trait, trait }, blessings = { trait, trait }, dump = display name }
local function write_weapon(gear)
	local id = gear and gear.id or ""
	local out = id ~= "" and hash(id, 4) or EMPTY .. "~"

	for i = 1, 2 do
		out = out .. hash_or_empty(gear and gear.perks[i])
	end

	for i = 1, 2 do
		out = out .. hash_or_empty(gear and gear.blessings[i])
	end

	if id ~= "" and gear.dump and gear.dump ~= "" then
		out = out .. hash(gear.dump, 3)
	end

	return out
end

local function write_curio(curio)
	local out = string.sub(curio.kind .. "~~~", 1, math.max(3, #curio.kind))

	for i = 1, 3 do
		out = out .. hash_or_empty(curio.perks[i])
	end

	return out
end

-- build: { class, tree = { names, picked }, stim = { names, picked } or nil, weapons = { melee, ranged }, curios = { 3 }, name }
local function write_code(build)
	local stim = ""

	if build.stim and next(build.stim.picked) then
		stim = write_tree(build.stim.names, build.stim.picked)
	end

	local parts = { "GUS1", build.class, write_tree(build.tree.names, build.tree.picked), stim, write_weapon(build.weapons[1]), write_weapon(build.weapons[2]) }

	for i = 1, 3 do
		parts[#parts + 1] = write_curio(build.curios[i])
	end

	local body = table.concat(parts, ".")
	local name = string.gsub(string.gsub(string.gsub(build.name or "", "^%s+", ""), "%s+$", ""), "%s+", "_")

	name = string.sub(string.gsub(name, "[^%w_]", ""), 1, 24)

	return body .. ".!" .. hash(body, 3) .. "." .. name
end

-- ------------------------------------------------------------------- names --

local function master(id)
	return id and rawget(MasterItems.get_cached(), id)
end

local function trait_hash(id)
	local item = master(id)

	return item and item.trait and hash(item.trait, 3)
end

local function clean(text)
	return (string.gsub(tostring(text), "{#.-}", ""))
end

local function safe_name(fallback, f, ...)
	local ok, text = pcall(f, ...)

	return ok and text and text ~= "" and clean(text) or fallback
end

local function weapon_name(item)
	return safe_name(string.match(item.name, "[^/]+$"), function ()
		return Items.weapon_lore_family_name(item) .. " " .. Items.weapon_lore_mark_name(item)
	end)
end

local function gear_name(item)
	return item.item_type == "GADGET" and safe_name("Curio", function ()
		return Localize(item.display_name)
	end) or weapon_name(item)
end

local function blessing_name(id)
	return safe_name("a blessing", function ()
		return Localize(master(id).display_name)
	end)
end

local function perk_name(id, rank)
	return safe_name("a perk", function ()
		return Items.trait_description(master(id), rank, 1)
	end)
end

-- -------------------------------------------------------------- what's wanted --

local function perk_folder(item)
	return item.item_type == "GADGET" and "gadget_common" or item.item_type == "WEAPON_MELEE" and "melee_common" or "ranged_common"
end

local function find_perk(item, wanted)
	local folder = "/perks/" .. perk_folder(item) .. "/"

	for id, data in pairs(MasterItems.get_cached()) do
		if type(id) == "string" and string.find(id, folder, 1, true) and data.trait and hash(data.trait, 3) == wanted then
			return id
		end
	end
end

-- Works out the target perks and blessings for one owned item, at the best tier unlocked.
local function targets(item, want)
	local is_gadget = item.item_type == "GADGET"
	local result = { perks = {}, traits = {}, notes = {} }

	local function add_perks(max_rank)
		for i = 1, is_gadget and 3 or 2 do
			local wanted = want[i]
			local id = wanted and wanted ~= EMPTY and find_perk(item, wanted)

			if id then
				result.perks[#result.perks + 1] = { id = id, hash = wanted, rank = max_rank }
			elseif wanted and wanted ~= EMPTY then
				result.notes[#result.notes + 1] = "a perk in this code isn't in the game any more"
			end
		end
	end

	if is_gadget then
		add_perks(4)

		return Promise.resolved(result)
	end

	return Managers.data_service.mastery:get_mastery_by_pattern(item.parent_pattern):next(function (mastery)
		local known = mastery and not table.is_empty(mastery)

		add_perks(known and Mastery.get_max_perk_rarity_unlocked_level(mastery) or 1)

		result.cap = known and Mastery.get_current_expertise_cap(mastery) or 0

		return Managers.data_service.crafting:trait_sticker_book(Items.trait_category(item))
	end):next(function (book)
		for i = 3, 4 do
			local wanted = want[i]

			if wanted and wanted ~= EMPTY then
				local found, rank = nil, 0

				for id, status in pairs(book) do
					if trait_hash(id) == wanted then
						found = id

						for r = 1, #status do
							if status[r] == SEEN then
								rank = r
							end
						end
					end
				end

				if found and rank > 0 then
					result.traits[#result.traits + 1] = { id = found, hash = wanted, rank = rank }
				else
					result.notes[#result.notes + 1] = found and blessing_name(found) .. " isn't unlocked in this weapon's mastery yet" or "a blessing in this code isn't on this weapon any more"
				end
			end
		end

		return result
	end)
end

local function find_trait(list, target)
	for i = 1, #(list or {}) do
		if trait_hash(list[i].id) == target.hash then
			return i, list[i].rarity or 0
		end
	end
end

local function free_index(list, wanted)
	for i = 1, #(list or {}) do
		local keep = false

		for j = 1, #wanted do
			keep = keep or trait_hash(list[i].id) == wanted[j].hash
		end

		if not keep then
			return i
		end
	end
end

-- -------------------------------------------------------------------- hadron --

local function ability_costs(recipe, item, tier)
	return Mechanicus.recipes[recipe].get_costs({ item = item, tiers = { tier } }) or {}
end

local function power(item)
	return tonumber((Items.expertise_level(item, true))) or 0
end

local function empower_data(item, cap)
	return { expertise_data = { start = power(item), current = cap, max_available = cap, max = Items.max_expertise_level() } }
end

-- The next single thing Hadron has to do to this item, or nil when it matches.
local function next_step(item, goal)
	local crafting = Managers.data_service.crafting
	local id = item.gear_id
	local is_gadget = item.item_type == "GADGET"

	if not is_gadget and goal.cap > power(item) then
		local data = empower_data(item, goal.cap)
		local costs = Mechanicus.recipes.upgrade_expertise.get_costs({ item = item }, data)

		return { text = "empower to " .. goal.cap, costs = costs, run = function ()
			return crafting:add_weapon_expertise(id, goal.cap / Items.get_expertise_multiplier(), costs)
		end }
	end

	if (item.rarity or 0) > 0 and Mechanicus.recipes.upgrade_item.is_valid_item(item) then
		local costs = ability_costs("upgrade_item", item)

		return { text = "consecrate", costs = costs, run = function ()
			return is_gadget and crafting:upgrade_gadget_rarity(id, costs) or crafting:upgrade_weapon_rarity(id, costs)
		end }
	end

	for _, kind in ipairs({ "perks", "traits" }) do
		for _, target in ipairs(goal[kind]) do
			local index, rank = find_trait(item[kind], target)

			if not index or rank < target.rank then
				index = index or free_index(item[kind], goal[kind])

				if index then
					local costs = ability_costs(kind == "perks" and "replace_perk" or "replace_trait", item, target.rank)
					local name = kind == "perks" and perk_name(target.id, target.rank) or blessing_name(target.id)

					return { text = name, costs = costs, run = function ()
						if kind == "perks" then
							return crafting:replace_perk_in_weapon(id, index, target.id, costs, target.rank)
						end

						return crafting:replace_trait_in_weapon(id, index, target.id, target.rank, costs)
					end }
				end
			end
		end
	end
end

local function add_costs(total, costs)
	for i = 1, #costs do
		total[costs[i].type] = (total[costs[i].type] or 0) + costs[i].amount
	end
end

-- Dry run on a copy. Fresh perks and blessings are random, so assume every one misses.
local function quote(item, goal)
	local copy = {}

	for _, key in ipairs({ "name", "item_type", "rarity", "baseItemLevel", "gear_id", "base_stats", "parent_pattern" }) do
		copy[key] = item[key]
	end

	copy.perks = table.clone(item.perks or {})
	copy.traits = table.clone(item.traits or {})

	local total, list, consecrated = {}, {}, false
	local first = next_step(copy, goal)

	if first and string.find(first.text, "empower", 1, true) then
		add_costs(total, first.costs)

		list[#list + 1] = first.text
		copy.baseItemLevel = math.max(copy.baseItemLevel or 0, MAX_LEVEL)
	end

	local dry = { cap = 0, perks = goal.perks, traits = goal.traits }

	while (copy.rarity or 0) > 0 and Mechanicus.recipes.upgrade_item.is_valid_item(copy) do
		add_costs(total, ability_costs("upgrade_item", copy))

		copy.rarity = copy.rarity + 1
		consecrated = true
	end

	if consecrated then
		list[#list + 1] = "consecrate to the top"

		for _, kind in ipairs({ "perks", "traits" }) do
			for i = #copy[kind] + 1, #goal[kind] do
				copy[kind][i] = { id = "?", rarity = 0 }
			end
		end
	end

	for _ = 1, MAX_STEPS do
		local step = next_step(copy, dry)

		if not step then
			break
		end

		add_costs(total, step.costs)

		list[#list + 1] = step.text

		for _, kind in ipairs({ "perks", "traits" }) do
			local done = false

			for _, target in ipairs(goal[kind]) do
				local index, rank = find_trait(copy[kind], target)

				if not index or rank < target.rank then
					index = index or free_index(copy[kind], goal[kind])

					if index then
						copy[kind][index] = { id = target.id, rarity = target.rank }
						done = true

						break
					end
				end
			end

			if done then
				break
			end
		end
	end

	return total, list
end

local function cost_text(total)
	local parts = {}

	for type, amount in pairs(total) do
		if amount > 0 then
			parts[#parts + 1] = string.format("%d %s", amount, type)
		end
	end

	table.sort(parts)

	return #parts > 0 and table.concat(parts, ", ") or "nothing"
end

-- -------------------------------------------------------------- picking gear --

local function match_score(item, want)
	local score = 0

	for i = 1, #want do
		if want[i] ~= EMPTY then
			local list = item.item_type ~= "GADGET" and i > 2 and item.traits or item.perks
			local index, rank = find_trait(list, { hash = want[i] })

			if index then
				score = score + (list == item.traits and 100 or 10) + rank
			end
		end
	end

	return score
end

local function pick_weapon(items, profile, slot, gear)
	local best, best_score

	for _, item in pairs(items) do
		if item.slots and table.contains(item.slots, slot) and hash(string.match(item.name, "[^/]+$"), 4) == gear.id and Items.is_item_compatible_with_profile(item, profile) then
			local score = match_score(item, gear.want) * 1000 + power(item)

			if not best or best_score < score then
				best, best_score = item, score
			end
		end
	end

	return best
end

local function pick_curio(items, gear, used)
	local wanted = CURIO[string.sub(gear.id, 1, 1)]
	local best, best_score

	for id, item in pairs(items) do
		local main = item.item_type == "GADGET" and not used[id] and item.traits and item.traits[1]
		local data = main and master(main.id)

		if data and data.trait == wanted then
			local score = (main.rarity or 0) * 1000000 + math.floor((main.value or 0) * 1000) * 1000 + match_score(item, gear.want)

			if not best or best_score < score then
				best, best_score = item, score
			end
		end
	end

	return best
end

local function other_loadouts_using(gear_id, except)
	local count = 0

	for _, preset in ipairs(ProfileUtils.get_profile_presets() or {}) do
		if preset.id ~= except then
			for _, id in pairs(preset.loadout or {}) do
				if id == gear_id then
					count = count + 1

					break
				end
			end
		end
	end

	return count
end

-- ----------------------------------------------------------------- commands --

local function blocked()
	local game_mode = Managers.state and Managers.state.game_mode
	local name = game_mode and game_mode:game_mode_name()

	if name ~= "hub" and name ~= "hub_singleplay" then
		return "You need to be on the Mourningstar for that."
	end

	if Managers.ui:view_active("inventory_background_view") then
		return "Close your inventory first."
	end

	if busy then
		return "Still working on the last one, give it a second."
	end
end

local function failed(what)
	return function (err)
		busy = nil

		mod:info("%s: %s", what, type(err) == "table" and table.tostring(err, 4) or tostring(err))
		say(what)
	end
end

local function fetch_items(player)
	return Managers.data_service.gear:fetch_inventory(player:character_id(), SLOTS)
end

local function choose_slots(layout, selected)
	local taken, choices = {}, 0

	for i = 1, #layout.nodes do
		local node = layout.nodes[i]

		if selected[node.widget_name] and node.target_slot and not node.choices then
			taken[node.target_slot] = true
		end
	end

	for i = 1, #layout.nodes do
		local node = layout.nodes[i]

		if selected[node.widget_name] and node.choices and #node.choices > 0 then
			choices = choices + 1

			for c = 1, #node.choices do
				local slot = node.choices[c].target_slot

				if not slot or not taken[slot] then
					selected[node.widget_name].choice = c

					if slot then
						taken[slot] = true
					end

					break
				end
			end
		end
	end

	return choices
end

local function new_loadout(player, profile, build, talents, picked, here)
	local id, preset

	if here then
		id, preset = here, ProfileUtils.get_profile_preset(here)
		preset.loadout = preset.loadout or {}
	else
		id, preset = ProfileUtils.add_profile_preset()
	end

	for slot, item in pairs(here and {} or profile.loadout) do
		local settings = ItemSlotSettings[slot]

		if settings and settings.equipped_in_inventory then
			preset.loadout[slot] = math.is_uuid(item.gear_id) and item.gear_id or item.name
		end
	end

	for slot, item in pairs(picked) do
		preset.loadout[slot] = item.gear_id
	end

	ProfileUtils.save_talent_nodes_for_profile_preset(id, talents, TalentLayoutParser.talents_version(profile))
	ProfileUtils.save_active_profile_preset_id(id)

	local names = get_mod("LoadoutNames")

	if names and names.set_loadout_name and build.name ~= "" then
		pcall(names.set_loadout_name, id, build.name)
	end

	return id
end

-- Brunt's sells weapon families, so match on the family. The mark gets fixed after buying.
local function find_offer(store, wanted)
	for _, offer in ipairs(store and store.offers or {}) do
		local choices = offer.description and offer.description.lootChoices
		local item = offer.sku and offer.sku.category == "item_instance" and choices and master(choices[1])
		local price = offer.price and offer.price.amount

		if item and item.parent_pattern == wanted.parent_pattern and item.item_type == wanted.item_type and price and price.type == "credits" and tonumber(price.amount) then
			return offer, { { type = "credits", amount = tonumber(price.amount) } }
		end
	end
end

-- ------------------------------------------------- mastery, blessings and rolls --

local function max_level(mastery)
	return Mastery.get_mastery_max_level(mastery)
end

local function needs_levels(mastery)
	return mastery and mastery.milestones and #mastery.milestones > 0 and (mastery.claimed_level or -1) + 1 < max_level(mastery)
end

local function sacrifice_xp(item_power)
	local rules = Managers.data_service.crafting:get_sacrifice_mastery_costs() or {}
	local steps = (item_power - (rules.minimumExpertiseLevel or 0)) / Items.get_expertise_multiplier() + 1

	return ((rules.baseReward or 25) + steps * (rules.masteryXpPerExpertiseLevel or 30)) * (rules.sacrifice_muiltiplier or 6)
end

local function ready_mastery_costs()
	local crafting = Managers.backend.interfaces.crafting

	return Promise.resolved(crafting:traits_mastery_costs() and true or crafting:refresh_traits_mastery_costs()):next(function ()
		return crafting:sacrifice_mastery_costs() and true or crafting:refresh_sacrifice_mastery_costs()
	end)
end

-- The blessing unlocks, in order, that get every wanted blessing to the top tier.
local function unlock_steps(book, want, points)
	local costs = Mastery.get_trait_costs()
	local price, gate = costs.trait_costs or {}, costs.trait_unlock_threshold or {}
	local tier, names, spent, steps, wanted = {}, {}, 0, {}, {}

	for id, status in pairs(book) do
		names[#names + 1] = id
		tier[id] = 0

		for r = 1, #status do
			if status[r] == SEEN then
				tier[id] = r
				spent = spent + (price[tostring(r)] or 0)
			end
		end

		for i = 3, 4 do
			if want[i] and want[i] ~= EMPTY and trait_hash(id) == want[i] then
				wanted[#wanted + 1] = id
			end
		end
	end

	table.sort(names)
	table.sort(wanted)

	local function next_of(id)
		for r = tier[id] + 1, #book[id] do
			if book[id][r] ~= "invalid" then
				return r
			end
		end
	end

	local function take(list)
		local best, best_cost

		for _, id in ipairs(list) do
			local next_tier = next_of(id)
			local cost = next_tier and price[tostring(next_tier)]

			if cost and spent >= (gate[tostring(next_tier)] or 0) and spent + cost <= points and (not best_cost or cost < best_cost) then
				best, best_cost = id, cost
			end
		end

		if best then
			tier[best] = next_of(best)
			spent = spent + best_cost
			steps[#steps + 1] = { trait_name = best, rarity = tier[best] }

			return true
		end
	end

	local function finished()
		for _, id in ipairs(wanted) do
			if next_of(id) then
				return false
			end
		end

		return true
	end

	while not finished() do
		if not take(wanted) and not take(names) then
			break
		end
	end

	return steps, finished()
end

-- What a finished weapon would get once its mastery is maxed.
local function best_goal(item, want, book)
	local goal = { cap = Items.max_expertise_level(), perks = {}, traits = {}, notes = {} }

	for i = 1, 2 do
		local id = want[i] and want[i] ~= EMPTY and find_perk(item, want[i])

		if id then
			goal.perks[#goal.perks + 1] = { id = id, hash = want[i], rank = 4 }
		end
	end

	for i = 3, 4 do
		for id, status in pairs(want[i] and want[i] ~= EMPTY and book or {}) do
			if trait_hash(id) == want[i] then
				goal.traits[#goal.traits + 1] = { id = id, hash = want[i], rank = #status }
			end
		end
	end

	return goal
end

local function template_stats(item)
	local template = WeaponTemplate.weapon_template_from_item(item)

	return template and template.base_stats or {}
end

local function dump_name(item, wanted)
	for _, stat in pairs(template_stats(item)) do
		if hash(stat.display_name, 3) == wanted then
			return stat.display_name
		end
	end
end

-- Where the dump stat lands once the weapon is fully empowered. 60 is a perfect roll.
local function dump_value(item, wanted)
	local known, stats = template_stats(item), {}
	local name = dump_name(item, wanted)

	if not name then
		return
	end

	for _, stat in ipairs(item.base_stats or {}) do
		local info = known[stat.name]

		if not info then
			return
		end

		stats[#stats + 1] = { name = stat.name, display_name = info.display_name, fraction = stat.value }
	end

	local final = Items.preview_stats_change(item, Items.max_expertise_level() - power(item), stats)

	return final and final[name] and final[name].value
end

-- -------------------------------------------------------------------- shopping --

local function plan_weapon(plan, job)
	local crafting, mastery_service = Managers.data_service.crafting, Managers.data_service.mastery
	local mastery, book, level

	return mastery_service:get_mastery_by_pattern(job.item.parent_pattern):next(function (data)
		mastery, level = data, needs_levels(data)

		return crafting:trait_sticker_book(Items.trait_category(job.item))
	end):next(function (data)
		book = data

		local points = level and Mastery.get_max_points(mastery) or Mastery.get_all_unlocked_points(mastery)

		job.unlock = #unlock_steps(book, job.gear.want, points) > 0

		if job.owned and not level then
			return
		end

		return Managers.data_service.store:get_credits_goods_store(true)
	end):next(function (store)
		if job.owned and not level and not job.unlock then
			return
		end

		local offer, price

		if store then
			offer, price = find_offer(store, job.item)

			if not offer then
				if not job.owned then
					say("You don't own the %s and Brunt's isn't selling it, so that slot stays as it is.", job.name)

					return
				end

				say("%s's mastery isn't maxed, and Brunt's isn't selling any to level it with.", job.name)

				level = false

				if not job.unlock then
					return
				end
			end
		end

		local want, fodder = job.gear.want, 0

		if not job.owned then
			job.dump = want[5] and want[5] ~= EMPTY and dump_name(job.item, want[5]) and want[5]

			if not job.dump then
				say("You don't own the %s. Pick its dump stat in the calculator and copy the code again, and I can buy one.", job.name)

				return
			end
		end

		if level then
			job.level = true
			fodder = math.ceil(Mastery.get_xp_for_max_level(mastery) / sacrifice_xp(LOW_POWER)) + 3
		end

		local goal = best_goal(job.item, want, book)
		local start = job.owned or { name = job.item.name, item_type = job.item.item_type, parent_pattern = job.item.parent_pattern, rarity = 1, baseItemLevel = MAX_LEVEL, base_stats = {} }
		local total, list = quote(start, goal)
		local buys = math.max(job.owned and 0 or MAX_TRIES, fodder + (job.owned and 0 or 1))

		if offer then
			add_costs(total, { { type = "credits", amount = price[1].amount * buys } })
		end

		if fodder > 0 then
			local sample = { name = job.item.name, item_type = job.item.item_type, parent_pattern = job.item.parent_pattern, rarity = 1, baseItemLevel = 380, base_stats = {} }

			for _, cost in ipairs(ability_costs("upgrade_item", sample)) do
				add_costs(total, { { type = cost.type, amount = cost.amount * fodder } })
			end
		end

		for type, amount in pairs(total) do
			plan.total[type] = (plan.total[type] or 0) + amount
		end

		job.offer, job.price, job.max_buys = offer, price, buys
		job.xp_needed, job.xp, job.spares, job.buys = level and Mastery.get_xp_for_max_level(mastery) or 0, 0, {}, 0
		plan.buys[#plan.buys + 1] = job

		if job.owned then
			plan.jobs_for[job.owned.gear_id] = true
		else
			say("You don't own the %s. I'll buy them at %d credits each until %s is the dump stat at 60, up to %d tries.", job.name, price[1].amount, safe_name("the right one", Localize, dump_name(job.item, job.dump)), MAX_TRIES)
		end

		if level then
			say("%s's mastery is %d of %d. I'll max it by buying up to %d spares, upgrading them to green and sacrificing them. Extras get discarded, and I only touch weapons I bought just now.", job.name, mastery.mastery_level or 0, max_level(mastery), fodder)
		elseif not job.owned then
			say("The ones that miss get discarded. I only ever touch weapons I bought just now.")
		end

		if job.unlock then
			say("%s: I'll spend mastery points to unlock its blessings.", job.name)
		end

		say("%s then gets: %s", job.name, #list > 0 and table.concat(list, ", ") or "nothing else")
	end)
end

local function plan_hadron(picked, build, preset_id, missing)
	local plan = { items = {}, buys = {}, jobs_for = {}, total = {}, spent = {}, preset_id = preset_id }
	local chain = ready_mastery_costs()

	for index = 1, 2 do
		local item = picked[SLOTS[index]]
		local job = item and { slot = SLOTS[index], gear = build.weapons[index], item = item, owned = item, name = gear_name(item) } or missing[SLOTS[index]]

		if job then
			chain = chain:next(function ()
				return plan_weapon(plan, job)
			end)
		end
	end

	for index, slot in ipairs(SLOTS) do
		local item = picked[slot]
		local gear = build.weapons[index] or build.curios[index - 2]

		if item then
			chain = chain:next(function ()
				return not plan.jobs_for[item.gear_id] and targets(item, gear.want)
			end):next(function (goal)
				if not goal then
					return
				end

				local total, list = quote(item, goal)

				for _, note in ipairs(goal.notes) do
					say("%s: %s.", gear_name(item), note)
				end

				if #list > 0 then
					for type, amount in pairs(total) do
						plan.total[type] = (plan.total[type] or 0) + amount
					end

					plan.items[#plan.items + 1] = { gear_id = item.gear_id, goal = goal, name = gear_name(item) }

					local shared = other_loadouts_using(item.gear_id, preset_id)

					say("%s needs: %s%s", gear_name(item), table.concat(list, ", "), shared > 0 and string.format(" (heads up: %d other loadout%s this one)", shared, shared == 1 and " uses" or "s use") or "")
				end
			end)
		end
	end

	return chain:next(function ()
		return plan
	end)
end

local function ready_costs()
	local crafting = Managers.backend.interfaces.crafting

	return crafting:crafting_costs() and Promise.resolved() or crafting:refresh_crafting_costs()
end

-- ------------------------------------------------------------------ export --
-- Read only: looks at what you have equipped and writes it as a calculator code.

-- The calculator's curio choices (src/logic/data.js CURIOS). Rolls in between go to the closest one.
local CURIO_CHOICES = {
	t = { min = 0.05, max = 0.2, options = { [15] = "t15", [16] = "t16", [17] = "t17" } },
	h = { min = 0.05, max = 0.25, options = { [19] = "h19", [21] = "h21" } },
	s = { fixed = "s3" },
	w = { fixed = "w1" },
}

local function curio_kind(item)
	local main = item and item.traits and item.traits[1]
	local data = main and master(main.id)

	for letter, trait in pairs(CURIO) do
		if data and data.trait == trait then
			local choice = CURIO_CHOICES[letter]

			if choice.fixed then
				return choice.fixed
			end

			local percent = math.floor((choice.min + (choice.max - choice.min) * (main.value or 1)) * 100 + 0.5)
			local best, gap

			for value, kind in pairs(choice.options) do
				if not gap or math.abs(value - percent) < gap or math.abs(value - percent) == gap and value > best then
					best, gap = value, math.abs(value - percent)
				end
			end

			return choice.options[best]
		end
	end
end

local function trait_names(list, count)
	local out = {}

	for i = 1, count do
		local entry = list and list[i]
		local data = entry and master(entry.id)

		out[i] = data and data.trait or ""
	end

	return out
end

-- The stat rolled lowest, which the calculator calls the dump stat. Nothing if they're all equal.
local function lowest_stat(item)
	local known, lowest, low_value, tie = template_stats(item), nil, nil, false

	for _, stat in ipairs(item.base_stats or {}) do
		local info = known[stat.name]

		if info and stat.value then
			if not low_value or stat.value < low_value then
				lowest, low_value, tie = info.display_name, stat.value, false
			elseif stat.value == low_value then
				tie = true
			end
		end
	end

	return not tie and lowest or ""
end

local function tree_picks(path, selected)
	local layout = path and require(path)

	if not layout then
		return nil
	end

	local names, picked = {}, {}

	for i = 1, #layout.nodes do
		local node = layout.nodes[i]
		local choice = selected[node.widget_name]
		local tier = type(choice) == "table" and (choice.tier or 0) or tonumber(choice) or 0

		names[#names + 1] = node.widget_name

		if tier > 0 and node.type ~= "start" then
			picked[node.widget_name] = true
		end
	end

	return { names = names, picked = picked }
end

local function loadout_name()
	local names = get_mod("LoadoutNames")
	local id = ProfileUtils.get_active_profile_preset_id()
	local ok, name = pcall(function ()
		return names.get_loadout_name(id, "")
	end)

	return ok and type(name) == "string" and name or ""
end

-- target = another player (strike team, or someone you inspected). Their profile is synced to us with
-- talents and every equipped item's blessings, perks and stats (profile_utils.lua pack/unpack_profile).
local function export(items, target)
	local me = Managers.player:local_player(1)
	local player = target or me
	local is_me = player == me
	local profile = player and not player.__deleted and player:profile()

	if not profile or not profile.archetype then
		return say(is_me and "I couldn't read your character just now. Try again in a second." or "I can't read that player's build right now. They may have left.")
	end

	if not is_me then
		items = nil
	end

	local archetype = profile.archetype
	local selected = profile.selected_nodes or {}
	local loadout = profile.loadout or {}

	-- The inventory copy has the rolled stats and perks; the loadout copy is the fallback.
	local function owned(slot)
		local item = loadout[slot]

		return item and items and item.gear_id and items[item.gear_id] or item
	end

	local build = {
		class = archetype.name,
		tree = tree_picks(archetype.talent_layout_file_path, selected),
		stim = tree_picks(archetype.specialization_talent_layout_file_path, selected),
		weapons = {},
		curios = {},
		name = is_me and loadout_name() or tostring(profile.name or ""),
	}

	for i = 1, 2 do
		local item = owned(SLOTS[i])

		build.weapons[i] = item and item.name and {
			id = string.match(item.name, "[^/]+$"),
			perks = trait_names(item.perks, 2),
			blessings = trait_names(item.traits, 2),
			dump = lowest_stat(item),
		} or nil
	end

	local filled = {}

	for i = 1, 3 do
		local item = owned(SLOTS[i + 2])
		local kind = curio_kind(item)

		if not kind then
			filled[#filled + 1] = i
		end

		build.curios[i] = { kind = kind or "t17", perks = kind and trait_names(item.perks, 3) or {} }
	end

	local code = write_code(build)
	-- Clipboard.put is the engine's own (view_element_player_social_popup.lua:268) and returns truthy when it worked.
	local ok, put = false, false

	if Clipboard and Clipboard.put then
		ok, put = pcall(Clipboard.put, code)
	end

	mod:info("export: %s", code)

	if ok and put and not is_me then
		say("%s's build code copied to your clipboard. Paste it on the calculator site.", tostring(profile.name or player:name()))
	elseif ok and put then
		say("Build code copied to your clipboard. Paste it on the calculator site.")
	else
		say("I couldn't copy it, so here's your build code. Copy it from the chat or the mod's log, then use Paste code on the calculator site.")
	end

	mod:echo("%s", code)

	if #filled > 0 then
		say("Heads up: curio slot %s had no curio I know, so the code puts +17%% Toughness there.", table.concat(filled, " and "))
	end
end

local set_up

function set_up(text, here, confirmed)
	local build, problem = read_code(text)

	if not build then
		return say(problem)
	end

	local player = Managers.player:local_player(1)
	local profile = player:profile()
	local archetype = profile.archetype

	if archetype.name ~= build.class then
		return say("That build is for %s. Switch to that character first.", safe_name(build.class, function ()
			return Localize(require("scripts/settings/archetype/archetypes")[build.class].archetype_name)
		end))
	end

	if (profile.current_level or 0) < 30 then
		return say("This character needs to be level 30 for a full build.")
	end

	if here then
		here = ProfileUtils.get_active_profile_preset_id()

		if not here or not ProfileUtils.get_profile_preset(here) then
			return say("You don't have a loadout selected. Pick one in your inventory first.")
		end

		if confirmed and confirmed ~= here then
			return say("You switched loadouts, so I stopped. Paste the code again.")
		end
	elseif #(ProfileUtils.get_profile_presets() or {}) >= PresetSettings.max_profile_presets then
		return say("Your loadouts are full. Select the one you want to replace, then use /build here and the code.")
	end

	local layout = require(archetype.talent_layout_file_path)
	local tree, points = read_tree(layout, build.tree)
	local stim_layout = archetype.specialization_talent_layout_file_path and require(archetype.specialization_talent_layout_file_path)
	local stim, stim_points

	if stim_layout and build.stim ~= "" then
		stim, stim_points = read_tree(stim_layout, build.stim)
	end

	if not tree or stim_layout and build.stim ~= "" and not stim then
		return say("The talent tree has changed since that code was made. Get an updated calculator and copy a new one.")
	end

	if not TalentLayoutParser.is_talent_selection_valid(profile, "talent_layout_file_path", tree) or stim and not TalentLayoutParser.is_talent_selection_valid(profile, "specialization_talent_layout_file_path", stim) then
		return say("Those talents don't connect up, so I stopped. Nothing changed.")
	end

	if here and not confirmed then
		local names, number = get_mod("LoadoutNames"), 0

		for i, preset in ipairs(ProfileUtils.get_profile_presets()) do
			number = preset.id == here and i or number
		end

		local ok, name = pcall(function ()
			return names.get_loadout_name(here, "")
		end)

		pending = { character_id = player:character_id(), confirm = function ()
			set_up(text, true, here)
		end }

		return say("This replaces the talents, weapons and curios in the loadout you have selected, number %d%s. Type /build yes to do it.", number, ok and type(name) == "string" and name ~= "" and string.format(" (%s)", name) or "")
	end

	local choices = choose_slots(layout, tree)
	local picked, missing = {}, {}

	busy, pending = true, nil

	fetch_items(player):next(function (items)
		if not items then
			error("no inventory")
		end

		local used = {}

		for i, gear in ipairs(build.weapons) do
			if string.sub(gear.id, 1, 3) ~= EMPTY then
				picked[SLOTS[i]] = pick_weapon(items, profile, SLOTS[i], gear)

				local own = picked[SLOTS[i]]
				local dump = own and gear.want[5] and dump_name(own, gear.want[5])

				if dump and (dump_value(own, gear.want[5]) or 60) > 60 then
					say("Heads up: your best %s doesn't dump %s, but I'll use it.", weapon_name(own), safe_name("that stat", Localize, dump))
				end

				if not own then
					local wanted

					for id, data in pairs(MasterItems.get_cached()) do
						if type(id) == "string" and string.find(id, "content/items/weapons/player/", 1, true) and hash(string.match(id, "[^/]+$"), 4) == gear.id then
							wanted = data

							break
						end
					end

					if wanted then
						missing[SLOTS[i]] = { slot = SLOTS[i], gear = gear, item = wanted, name = weapon_name(wanted) }
					else
						say("The %s in this code isn't in the game any more.", i == 1 and "melee weapon" or "gun")
					end
				end
			end
		end

		for i, gear in ipairs(build.curios) do
			local kind = string.sub(gear.id, 1, 1)

			if CURIO[kind] then
				local curio = pick_curio(items, gear, used)

				if curio then
					used[curio.gear_id] = true
					picked[SLOTS[i + 2]] = curio
				else
					say("You don't have another %s curio, so I left curio slot %d alone.", CURIO_NAME[kind], i)
				end
			end
		end

		return Managers.data_service.talents:set_talents_v2(player, player:character_id(), {
			layout = layout,
			node_tiers = tree,
		}, stim and stim_points > 0 and {
			layout = stim_layout,
			node_tiers = stim,
		} or nil)
	end):next(function ()
		return table.is_empty(picked) or Items.equip_slot_items(picked)
	end):next(function (equipped)
		local talents = table.clone(tree)

		if stim and stim_points > 0 then
			table.merge(talents, stim)
		elseif stim_layout and profile.selected_nodes then
			TalentLayoutParser.filter_layout_talents(profile, "specialization_talent_layout_file_path", profile.selected_nodes, talents)
		end

		local id = new_loadout(player, profile, build, talents, picked, here)

		say("%s is set up %s with %d talent points.", build.name ~= "" and build.name or "Your build", here and "in this loadout" or "as a new loadout", points)

		if equipped == false then
			say("The game wouldn't equip the gear just now. Switch loadouts and back to try again.")
		end

		if choices > 1 then
			say("Check that your two abilities are on the keys you want.")
		end

		return ready_costs():next(function ()
			return plan_hadron(picked, build, id, missing)
		end):next(function (plan)
			busy = nil

			if #plan.items == 0 and #plan.buys == 0 then
				return
			end

			pending = plan
			pending.picked = picked
			pending.character_id = player:character_id()

			say("All of that costs up to: %s. Type /build yes to do it. Nothing's been spent.", cost_text(plan.total))
		end):catch(failed("The loadout's done, but I couldn't work out the Hadron part."))
	end):catch(failed("Something went wrong setting that up. Check your talents before you queue."))
end

local function run_hadron()
	local plan = pending
	local player = Managers.player:local_player(1)

	if not plan or plan.character_id ~= player:character_id() then
		return say("There's nothing waiting. Use /build and a code first.")
	end

	if plan.confirm then
		pending = nil

		return plan.confirm()
	end

	busy, pending = true, nil

	local function spend(costs)
		local after = table.clone(plan.spent)

		add_costs(after, costs)

		for type, amount in pairs(after) do
			if amount > (plan.total[type] or 0) then
				error("cost went over the quote")
			end
		end

		return after
	end

	local function buy_one(job)
		if job.unsure then
			-- An unclear failure might still have gone through. Never risk paying twice.
			error("purchase already tried")
		end

		local after = spend(job.price)

		job.unsure = true
		job.buys = job.buys + 1

		return Managers.data_service.store:purchase_item(job.offer):next(function (result)
			local new = result and result.items and result.items[1]
			local gear_id = new and new.uuid or error("Brunt's didn't say what it sold")

			job.unsure = nil
			plan.spent = after
			job.spares[#job.spares + 1] = gear_id

			return fetch_items(player)
		end):next(function (items)
			local item = items and items[job.spares[#job.spares]] or error("the new weapon isn't in the inventory")

			if item.parent_pattern ~= job.item.parent_pattern then
				error("Brunt's sold the wrong kind of weapon")
			end

			if job.dump and not job.hit then
				local value = dump_value(item, job.dump) or math.huge

				if value < (job.best_value or math.huge) then
					job.spares[#job.spares] = job.best
					job.best, job.best_value = item.gear_id, value
				end

				job.hit = value <= 60
			end
		end)
	end

	-- Sacrifices or discards misses. Only ids in job.spares, which only buy_one() fills.
	local function clear_spares(job)
		local crafting = Managers.data_service.crafting
		local ids, chain = {}, Promise.resolved()
		local levelling = job.level and job.xp < job.xp_needed

		local count = math.min(#job.spares, BATCH)

		if levelling then
			count = math.min(count, math.ceil((job.xp_needed - job.xp) / sacrifice_xp(LOW_POWER)))
		end

		for i = 1, count do
			ids[i] = job.spares[i]
		end

		if #ids == 0 then
			return chain
		end

		if levelling then
			for _, id in ipairs(ids) do
				chain = chain:next(function ()
					return fetch_items(player)
				end):next(function (items)
					local item = items and items[id] or error("a spare is missing")

					if item.rarity >= 2 then
						return
					end

					local costs = ability_costs("upgrade_item", item)
					local after = spend(costs)

					return crafting:upgrade_weapon_rarity(id, costs):next(function ()
						plan.spent = after
					end)
				end)
			end
		end

		return chain:next(function ()
			for _, id in ipairs(ids) do
				if id == job.best or job.owned and id == job.owned.gear_id then
					error("a keeper was in the spares")
				end
			end

			for _ = 1, #ids do
				table.remove(job.spares, 1)
			end

			if not levelling then
				return Managers.data_service.gear:delete_gear_batch(ids)
			end

			return crafting:extract_weapon_mastery(job.item.parent_pattern, ids):next(function (result)
				if not result or (result.amount or 0) <= 0 then
					error("the sacrifice gave no mastery")
				end

				job.xp = job.xp + result.amount
			end)
		end)
	end

	local function pending_xp(job)
		return job.xp + #job.spares * sacrifice_xp(LOW_POWER)
	end

	local function shop(job)
		local hunting = job.dump and not job.hit and job.buys < MAX_TRIES
		local levelling = job.level and pending_xp(job) < job.xp_needed

		if (hunting or levelling) and job.buys < job.max_buys then
			return buy_one(job):next(function ()
				return #job.spares >= BATCH and clear_spares(job) or nil
			end):next(function ()
				return shop(job)
			end)
		end

		-- Coming back round also buys a few more if the mastery estimate fell short.
		return #job.spares > 0 and clear_spares(job):next(function ()
			return shop(job)
		end) or Promise.resolved()
	end

	local function claim(job, tries)
		local service = Managers.data_service.mastery

		return service:get_mastery_by_pattern(job.item.parent_pattern):next(function (mastery)
			if not needs_levels(mastery) then
				return
			end

			if tries <= 0 then
				return say("%s's mastery got to %d of %d.", job.name, (mastery.claimed_level or -1) + 1, max_level(mastery))
			end

			return service:claim_levels_by_new_exp(mastery):next(function ()
				return Promise.delay(1)
			end):next(function ()
				return claim(job, tries - 1)
			end)
		end)
	end

	local function unlock(job)
		local service = Managers.data_service.mastery
		local mastery

		return service:get_mastery_by_pattern(job.item.parent_pattern):next(function (data)
			mastery = data

			return Managers.data_service.crafting:trait_sticker_book(Items.trait_category(job.item))
		end):next(function (book)
			local steps = unlock_steps(book, job.gear.want, Mastery.get_all_unlocked_points(mastery))

			return #steps > 0 and service:purchase_traits(job.item.parent_pattern, steps) or nil
		end)
	end

	local function set_mark(job)
		if job.owned then
			return Promise.resolved(job.owned)
		end

		return fetch_items(player):next(function (items)
			local item = items and items[job.best] or error("the new weapon isn't in the inventory")

			if item.name == job.item.name then
				return item
			end

			return Managers.data_service.mastery:switch_mark(job.best, job.item.name):next(function ()
				Managers.data_service.gear:invalidate_gear_cache()

				return fetch_items(player)
			end):next(function (fresh)
				local switched = fresh and fresh[job.best]

				if not switched or switched.name ~= job.item.name then
					error("the mark didn't change")
				end

				return switched
			end)
		end)
	end

	local function buy(index)
		local job = plan.buys[index]

		if not job then
			return Promise.resolved()
		end

		if job.done then
			return buy(index + 1)
		end

		return (job.offer and shop(job) or Promise.resolved()):next(function ()
			if job.dump and not job.told then
				job.told = true

				if job.hit then
					say("Got the right roll on the %s after %d %s.", job.name, job.buys, job.buys == 1 and "buy" or "buys")
				else
					say("No perfect roll on the %s in %d buys, so I kept the closest one.", job.name, job.buys)
				end
			end

			return job.level and claim(job, 10) or nil
		end):next(function ()
			return (job.unlock or job.level) and unlock(job) or nil
		end):next(function ()
			return set_mark(job)
		end):next(function (item)
			plan.picked[job.slot] = item

			if not job.owned then
				ProfileUtils.save_item_id_for_profile_preset(plan.preset_id, job.slot, item.gear_id)
			end

			return targets(item, job.gear.want):next(function (goal)
				for _, note in ipairs(goal.notes) do
					say("%s: %s.", job.name, note)
				end

				job.done = true
				plan.items[#plan.items + 1] = { gear_id = item.gear_id, goal = goal, name = job.name }

				return buy(index + 1)
			end)
		end)
	end

	local function work(index, steps)
		local job = plan.items[index]

		if not job then
			return Promise.resolved()
		end

		return fetch_items(player):next(function (items)
			local item = items and items[job.gear_id]

			if not item then
				error(job.name .. " is gone")
			end

			local step = next_step(item, job.goal)

			if not step then
				say("%s is done.", job.name)

				return work(index + 1, 0)
			end

			local after = spend(step.costs)

			if steps >= MAX_STEPS then
				error("too many steps")
			end

			return step.run():next(function ()
				plan.spent = after

				return work(index, steps + 1)
			end)
		end)
	end

	Managers.data_service.store:combined_wallets():next(function (wallets)
		for type, amount in pairs(plan.total) do
			local wallet = wallets:by_type(type)
			local have = wallet and wallet.balance and wallet.balance.amount or 0

			if have < amount - (plan.spent[type] or 0) then
				busy = nil
				pending = plan

				return say("Not enough %s: you have %d and it could take %d. Nothing's been spent.", type, have, amount)
			end
		end

		say(#plan.buys > 0 and "Buying and building. This can take a minute..." or "Hadron's working on it...")

		local function equip()
			return ProfileUtils.get_active_profile_preset_id() ~= plan.preset_id or Items.equip_slot_items(plan.picked)
		end

		-- Equip before Hadron too, so new weapons are in hand even if an upgrade fails.
		return buy(1):next(function ()
			return #plan.buys == 0 or equip()
		end):next(function ()
			return work(1, 0)
		end):next(equip):next(function ()
			busy = nil

			say("All done. Spent: %s.", cost_text(plan.spent))
		end)
	end):catch(function (err)
		failed("Something stopped partway, so I stopped too.")(err)
		say("Spent so far: %s.", cost_text(plan.spent))

		for _, job in ipairs(plan.buys) do
			if job.unsure then
				return say("I'm not sure the %s purchase went through. Check your inventory before you try again.", job.name)
			end
		end

		pending = plan

		say("Type /build yes to pick up where it left off.")
	end)
end

-- ------------------------------------------------------- other people's builds --
-- The inspect screen is InventoryBackgroundView opened read-only with that player in context.player
-- (player_hub_inspect_interaction.lua, player_character_options_view.lua). Remember who it was.
local inspected, inspect_open

mod:hook_safe(CLASS.InventoryBackgroundView, "init", function (self, settings, context)
	local player = context and context.player

	if player and context.is_readonly and player ~= Managers.player:local_player(1) then
		inspected, inspect_open = player, self
	end
end)

mod:hook_safe(CLASS.InventoryBackgroundView, "on_exit", function (self)
	if inspect_open == self then
		inspect_open = nil
	end
end)

local function run_export(target)
	local function run(items)
		local ok, err = pcall(export, items, target)

		if not ok then
			mod:info("export: %s", tostring(err))
			say("Something stopped the export. Nothing changed. Try again in a second.")
		end
	end

	if target then
		return run(nil)
	end

	return fetch_items(Managers.player:local_player(1)):next(run, function (err)
		mod:info("export inventory: %s", type(err) == "table" and table.tostring(err, 3) or tostring(err))
		run(nil)
	end)
end

local function alive(player)
	return player and not player.__deleted and player:profile() and player
end

-- Everyone else here: your teammates in a mission, the people in your instance on the Mourningstar.
local function others()
	local me, list = Managers.player:local_player(1), {}

	for _, player in pairs(Managers.player:human_players()) do
		if player ~= me and alive(player) then
			list[#list + 1] = player
		end
	end

	table.sort(list, function (a, b)
		return string.lower(tostring(a:name())) < string.lower(tostring(b:name()))
	end)

	return list
end

local function label(player)
	local profile = player:profile()

	return string.format("%s (%s)", tostring(player:name()), tostring(profile and profile.name or "?"))
end

local function export_them()
	local target = alive(inspected)

	if not target then
		return say("Inspect someone first, then try again.")
	end

	run_export(target)
end

local function export_by(word)
	local list = others()

	if word == "list" then
		if #list == 0 then
			return say("Nobody else is here right now.")
		end

		for i, player in ipairs(list) do
			say("%d  %s", i, label(player))
		end

		return say("Type /build export and a number or part of a name.")
	end

	local number = tonumber(word)

	if number then
		if not list[number] then
			return say("There's no player %d. Type /build export list to see the numbers.", number)
		end

		return run_export(list[number])
	end

	local found = {}

	for _, player in ipairs(list) do
		local profile = player:profile()
		local names = string.lower(tostring(player:name()) .. " " .. tostring(profile and profile.name or ""))

		if string.find(names, string.lower(word), 1, true) then
			found[#found + 1] = player
		end
	end

	if #found == 1 then
		return run_export(found[1])
	end

	if #found == 0 then
		return say("Nobody here matches \"%s\". Type /build export list to see who's here.", word)
	end

	say("More than one player matches \"%s\":", word)

	for _, player in ipairs(found) do
		say("  %s", label(player))
	end
end

-- Keybinds (set in the mod's options). Only read, so they work anywhere.
mod.export_own_key = function ()
	run_export(nil)
end

mod.export_them_key = function ()
	export_them()
end

mod:command("build", mod:localize("cmd"), function (...)
	local text = table.concat({ ... }, " ")

	-- Only reads, so it works anywhere, even in a mission.
	local word = string.match(text, "^[Ee][Xx][Pp][Oo][Rr][Tt]%s*(.-)%s*$")

	if word then
		local lower = string.lower(word)

		if lower == "" or lower == "me" then
			return run_export(nil)
		elseif lower == "them" then
			return export_them()
		end

		return export_by(lower == "list" and "list" or word)
	end

	local reason = blocked()

	if reason then
		return say(reason)
	end

	if string.lower(text) == "yes" then
		return run_hadron()
	end

	if text == "" then
		text = Clipboard and Clipboard.get() or ""
	end

	local rest = string.match(text, "^[Hh][Ee][Rr][Ee]%s*(.*)$")

	if rest == "" then
		rest = Clipboard and Clipboard.get() or ""
	end

	set_up(rest or text, rest ~= nil)
end)

mod._test = { highlight = highlight, dump_value = dump_value, unlock_steps = unlock_steps, hash = hash, read_code = read_code, read_tree = read_tree, write_code = write_code, write_tree = write_tree, curio_kind = curio_kind, lowest_stat = lowest_stat, tree_picks = tree_picks }
