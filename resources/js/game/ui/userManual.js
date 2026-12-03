import { AUDIO_PATHS, CozyAudio } from '../audio.js';
import { escapeHtml } from '../assets.js';
import { CozyModal } from './modal.js';
import { CozyNotice } from './toast.js';
import { enableTutorialReplay } from './tutorialGuide.js';

const MANUAL_TABS = [
    {
        id: 'basics',
        label: 'Basics',
        icon: '/assets/images/ui/icon_book.webp',
        title: 'Game Basics & Daily Shift',
        intro: 'Run your Maple Street pizzeria from 9:00 AM to 9:00 PM, craft custom pies, and complete 45 cozy story chapters.',
        sections: [
            {
                heading: 'Shift Clock & 9:00 PM Overtime',
                body: 'Every day opens at 9:00 AM and runs until 9:00 PM. If a customer is already at the counter or in the kitchen when 9:00 PM arrives, you enter Overtime to finish that final order before the shop closes.',
            },
            {
                heading: 'Coins, Gems & Chef Rank',
                body: 'Earn Coins from pizza sales and tips to buy upgrades, decor, kitchen skins, and pantry stock. Earn Gems from chapter milestones, quests, and achievements for rare sets and helpers. Baking pizzas grants Chef XP that permanently increases your pizza pay and guest calm.',
            },
            {
                heading: 'Hot Streak (Combo Fever)',
                body: 'Serve 3 or more Perfect orders in a row to ignite Hot Streak! While active, you earn bonus XP and generous tips until an order misses.',
            },
            {
                heading: 'Chapter Mastery & Daily Rush Challenge',
                body: 'Master each chapter via Story Choices, Special Orders, and Perfect Pizzas. Looking for a ranked sprint? Tap Daily Rush on the Main Menu or Morning Briefing to bake 4 seeded specialty orders, earn +120 Coins & +5 Gems once per day, and climb the Top 20 daily leaderboard!',
            },
            {
                heading: 'Audio Mixer & Ambience',
                body: 'Adjust Music, Sound FX, and cozy Ambience (woodfire oven crackle and cafe chatter) independently in Settings or directly from the Pause window.',
            },
        ],
    },
    {
        id: 'counter',
        label: 'Counter',
        icon: '/assets/images/ui/icon_people.webp',
        title: 'Dining Room & Customer Counter',
        intro: 'Welcome arriving neighbors, decode creative pizza requests, and keep guests happy.',
        sections: [
            {
                heading: 'Greeting Guests (!) & Rush Hours',
                body: 'Tap the bouncing ! badge above arriving guests to invite them to the counter. During Lunch Rush (12:00–2:00 PM) and Dinner Rush (6:00–8:00 PM), extra guests visibly line up outside the window — serving them at 60%+ patience earns a +15% Rush Speed tip bonus!',
            },
            {
                heading: 'Dietary Alerts & VIP Food Critics',
                body: 'Watch for green Dietary badges (Vegan, Vegetarian, Dairy-Free, Wheat Only) — honoring allergies avoids steep penalties. Starting Day 2, a gold ★ VIP Food Critic visits once per shift: impressing them pays 2× Coins & Tips, +2 Gems, and unlocks Viral Buzz (+25% Tips all day tomorrow)!',
            },
            {
                heading: 'What? & Order Slip',
                body: 'Not sure what a customer means by a riddle or nickname? Tap What? for a clearer explanation, and tap Order Slip if you want an exact ingredient breakdown. Tap Bake! when ready.',
            },
            {
                heading: 'Delivery, Quests & Interactive Decor',
                body: 'Tap Delivery when a SliceDash ticket arrives for bonus earnings. Tap Quests to claim daily coin and gem goals. Tap your shop cat, mascot, wall art, or espresso machine on the floor for fun reactions!',
            },
        ],
    },
    {
        id: 'pantry',
        label: 'Pantry & Garden',
        icon: '/assets/images/ui/garden_basil.webp',
        title: 'Pantry Stock & Rooftop Herb Garden',
        intro: 'Keep shelves stocked through the Pantry drawer or harvest FREE fresh ingredients from your Rooftop Garden.',
        sections: [
            {
                heading: 'How Pantry Units Work',
                body: 'Every pizza base consumes 4 pantry units, plus extra units for toppings and optional side add-ons (and 4 units if you trash a pie). You cannot spread sauce, cheese, or place toppings when stock runs out.',
            },
            {
                heading: 'Rooftop Herb Garden (Free Stock!)',
                body: 'Open Garden from Main Menu or Morning Briefing to plant Basil, Roma Tomato, Garlic, or Jalapeno across 4 planters. Plots grow +1 stage each morning and +1 stage when watered — harvest at stage 3 for +18 to +26 FREE Pantry Units plus +12 Chef XP!',
            },
            {
                heading: 'Restocking & Upgrades',
                body: 'Tap the green Pantry % button anytime to restock (1 Coin buys 2 pantry units). Upgrade Pantry Shelves to expand capacity and Artisan Flour Mill to cut pantry usage per pizza.',
            },
            {
                heading: 'Community Emergency Crate',
                body: 'If both your Pantry and Coins ever drop too low to finish an order, neighbors pitch in with a free Community Crate so you can never get stuck.',
            },
        ],
    },
    {
        id: 'prep',
        label: 'Prep',
        icon: '/assets/images/ui/icon_pizza.webp',
        title: 'Prep Workstation & Cold Rail',
        intro: 'Everything you need sits flush in the built-in cold rail right above your pizza peel.',
        sections: [
            {
                heading: 'Swiping the 2-Row Cold Rail',
                body: 'Dough (Classic & Wheat), Sauces (Tomato, Pesto, Garlic), Cheese, and all unlocked Toppings live in the top cold-rail trough. Drag left/right, scroll, or tap the side arrows to reach more ingredients as your menu grows.',
            },
            {
                heading: 'Half-and-Half Sauces & Cheese',
                body: 'Starting Day 4, adventurous guests may request split sauces (like Left Tomato / Right Pesto) or cheese on only one half! Switch sauce bins freely without erasing the other half — or tap Spread Sauce / Cheese to auto-coat the exact halves requested.',
            },
            {
                heading: 'Placing Toppings & Auto Helpers (★)',
                body: 'Tap a topping bin, then tap the pizza to place slices neatly. Watch for Half-and-Half orders using the Guide grid! Bins marked ★ have an unlocked Topping Helper—tap the pizza (or Auto button) to place pieces one by one automatically in the exact zone the customer asked for.',
            },
            {
                heading: 'Order Ticket, Recipes & Trash',
                body: 'Tap Order anytime to review the customer request (including dietary alerts and requested sides), Recipes to check standard builds, Undo to remove your last topping, or Trash to start over with fresh dough.',
            },
        ],
    },
    {
        id: 'oven',
        label: 'Oven',
        icon: '/assets/images/ui/icon_flame.webp',
        title: 'Wood-Fired Oven & Hearth Stoking',
        intro: 'Keep your woodfire blazing, slide your pizza onto the stone, and pull it out at peak crispiness.',
        sections: [
            {
                heading: 'Launching & Pulling Out',
                body: 'Tap Put In Oven, tap directly on the pizza, or swipe upward on the peel to slide your pie into the flames. Tap Take Out, tap the pizza, or swipe downward to pull it back onto the peel.',
            },
            {
                heading: 'Stoking the Woodfire Hearth',
                body: 'Each baked pizza gradually cools your hearth stone. Tap Stoke Wood (or press F) to roar the fire back up to 540°F for +22% faster baking and a wider green sweet-spot margin!',
            },
            {
                heading: 'Reading the Heat Gauge & Cues',
                body: 'Watch the moving white marker along the heat bar: aim for the green band (Golden Crisp or Well-Done). Listen for the soft chime and golden sparkle burst when ready—dark smoke warns before burning.',
            },
            {
                heading: 'Double Oven & Gino Guard',
                body: 'With Double Oven Rack unlocked, tap Rack 2 & Next on multi-pizza orders to bake one pie while prepping the next. Hiring Gino activates Oven Guard to pause baking right on target!',
            },
        ],
    },
    {
        id: 'slice',
        label: 'Slice & Sides',
        icon: '/assets/images/ingredients/tool_cutter.webp',
        title: 'Slicing, Side Add-Ons & Boxing',
        intro: 'Make clean cuts across the center, pack requested side items, and box your hot order.',
        sections: [
            {
                heading: 'How to Slice',
                body: 'Swipe straight across the center of the pizza from edge to edge. 2 cuts make 4 slices, 3 cuts make 6 slices, and 4 cuts make 8 slices. Match the exact count shown on the top-right counter.',
            },
            {
                heading: 'Side Add-On Tray (Day 2+)',
                body: 'Garlic Knots, Marinara Dip, Craft Sodas, Amalfi Lemonade, and Truffle Breadsticks unlock as you progress! When a customer asks for a side, it glows with a Wanted badge in the Side Add-On tray — tap it once before boxing for extra Coins & Tips.',
            },
            {
                heading: 'Slice Guides & Auto-Cutter',
                body: 'Upgrading Auto-Slicer or hiring Pippa displays dotted guide lines for crisp symmetry. Hiring Ada automatically cuts every pizza into the exact requested slices as soon as you reach the Slice deck!',
            },
            {
                heading: 'Reset Slices & Box & Serve',
                body: 'Made a crooked cut? Tap Reset Slices before boxing. When the slice count turns green (and any wanted side is packed), tap Box & Serve! to fold your custom box and serve.',
            },
        ],
    },
    {
        id: 'shop',
        label: 'Shop & Skins',
        icon: '/assets/images/ui/icon_bundle.webp',
        title: 'Decor, Kitchen Skins & Exterior Storefront',
        intro: 'Customize your interior, kitchen stations, and street-facing storefront while unlocking real gameplay perks.',
        sections: [
            {
                heading: 'Exterior Storefront (Awning, Planters, Sign)',
                body: 'Browse Awning, Planters, and Street Sign tabs in the Decor Shop! Your chosen exterior pieces appear live through the front window and add real Tip, Patience, and Cozy Style Score perks.',
            },
            {
                heading: 'Kitchen Workstations (Prep, Oven, Slice)',
                body: 'Browse Prep Table, Oven, and Slice Deck tabs in the Shop to equip unique custom kitchen skins and architectural ovens. Each upgrade changes your live kitchen backdrop and boosts Tips, Calm, Oven Speed, or XP.',
            },
            {
                heading: 'Dining Room & Live Preview',
                body: 'Customize Walls, Flooring, Counter, Tables, Lights, Signs, Pizza Boxes, Shop Pets, and Mascot. Tap View on any item or Theme Set to preview it live before buying—and tap Full View to inspect closely.',
            },
            {
                heading: 'Style Prestige & Theme Set Bonuses',
                body: 'Every piece you collect raises your Cozy Style Score (1★ to 5★). Placing enough pieces from a Theme Set activates its extra Set Bonus for even bigger tips and calmer guests.',
            },
        ],
    },
    {
        id: 'staff',
        label: 'Staff & Gear',
        icon: '/assets/images/ui/icon_star.webp',
        title: 'Assistants, Kitchen Gear & Helpers',
        intro: 'Invest your earnings in reliable teammates and pro kitchen equipment.',
        sections: [
            {
                heading: 'Hiring & Training Staff',
                body: 'Each assistant brings specialized perks: Milo speeds up sauce/cheese prep, Pippa shows live topping counts & guides, Gino guards your oven against burns, Mochi charms waiting guests for higher tips, and Ada auto-slices perfectly. Toggle staff On/Off shift anytime.',
            },
            {
                heading: 'Kitchen Gear Upgrades',
                body: 'Visit Upgrades to level up Turbo Oven, Stone Heat Deck, Smart Ladle, Double Oven Rack, Auto-Slicer, Warming Lamp, Golden Tip Jar, Artisan Flour Mill, Express Prep Counter, VIP Reservation Book, and Pantry Shelves.',
            },
            {
                heading: 'Topping Helpers (★)',
                body: 'Under Upgrades → Topping Helpers, unlock permanent Auto-Buddies for individual ingredients so tapping the pizza automatically places crisp, accurate rings in seconds.',
            },
        ],
    },
    {
        id: 'hotkeys',
        label: 'Hotkeys',
        icon: '/assets/images/ui/icon_settings.webp',
        title: 'Desktop Keyboard Shortcuts',
        intro: 'Speed through Lunch & Dinner Rushes with fast keyboard controls on desktop.',
        sections: [
            {
                heading: 'Prep & Toppings',
                body: '1–9 select top cold-rail bins · C selects Cheese · S runs Spread Sauce/Cheese or Auto-Topping · X or Backspace clears base or undoes last topping · G toggles Half/Quarter Guide.',
            },
            {
                heading: 'Oven & Slicing',
                body: 'Tab cycles Prep / Oven / Slice stages · Space launches or pulls pizza in Oven (or adds a clean slice cut on Slice deck) · F stokes the woodfire hearth · D swaps Double Oven Rack 2.',
            },
            {
                heading: 'Serving & Reference',
                body: 'Enter advances to Oven, Slice, or Box & Serve · O toggles the Order Ticket · R opens the Recipe Book · ? opens this Player Manual right to your current station.',
            },
            {
                heading: 'Dining Floor Counter',
                body: 'Space or Enter greets arriving guests, advances dialogue, launches Bake!, and welcomes the next customer · W asks "What?" or opens the Order Slip.',
            },
        ],
    },
];

export function openUserManual(initialTab = 'basics', { onClose = null } = {}) {
    let activeTab = MANUAL_TABS.some((t) => t.id === initialTab) ? initialTab : 'basics';

    const renderBody = () => {
        const current = MANUAL_TABS.find((t) => t.id === activeTab) || MANUAL_TABS[0];
        const tabsHtml = MANUAL_TABS.map((t) => `
            <button type="button" data-manual-tab="${t.id}"
                class="cozy-btn ${t.id === activeTab ? 'cozy-btn-terracotta' : 'cozy-btn-cream'} px-3 py-1.5 text-xs shrink-0">
                ${escapeHtml(t.label)}
            </button>
        `).join('');

        const cardsHtml = current.sections.map((s) => `
            <div class="cozy-card-flat bg-[#FAF4EA] p-3 space-y-1">
                <div class="text-xs sm:text-sm font-black text-[#3A2E34]">${escapeHtml(s.heading)}</div>
                <p class="text-xs font-bold text-[#4B4756] leading-relaxed">${escapeHtml(s.body)}</p>
            </div>
        `).join('');

        return `
            <div class="space-y-3">
                <div class="flex items-center gap-1.5 cozy-scroll-x pb-1">${tabsHtml}</div>
                <div class="cozy-card-flat bg-[#FFF6DE] p-3 flex items-center gap-3">
                    <img src="${current.icon}" alt="" class="w-9 h-9 object-contain shrink-0">
                    <div class="min-w-0">
                        <div class="text-sm font-black text-[#3A2E34]">${escapeHtml(current.title)}</div>
                        <p class="text-xs font-bold text-[#7A3920] leading-snug">${escapeHtml(current.intro)}</p>
                    </div>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">${cardsHtml}</div>
            </div>
        `;
    };

    const bindTabs = () => {
        const bodyEl = document.getElementById('cozy-modal-body');
        if (!bodyEl) return;
        bodyEl.querySelectorAll('[data-manual-tab]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const next = btn.dataset.manualTab;
                if (!next || next === activeTab) return;
                CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
                activeTab = next;
                bodyEl.innerHTML = renderBody();
                bindTabs();
            });
        });
    };

    CozyModal.show({
        title: 'Cozy Crust Player Manual',
        icon: '/assets/images/ui/icon_book.webp',
        size: 'lg',
        body: renderBody(),
        footer: `
            <button type="button" id="btn-manual-replay-tut" class="cozy-btn cozy-btn-butter px-4 py-2 text-xs sm:text-sm">
                Replay Live Tutorial
            </button>
            <button type="button" id="btn-manual-done" class="cozy-btn cozy-btn-sage px-5 py-2 text-xs sm:text-sm">
                Got It
            </button>
        `,
        onClose,
    });

    bindTabs();

    document.getElementById('btn-manual-replay-tut')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        enableTutorialReplay();
        CozyModal.close(true);
        CozyNotice.show('Live Tutorial Enabled', 'Follow the animated pointer on the floor and kitchen.', 'info');
    });

    document.getElementById('btn-manual-done')?.addEventListener('click', () => {
        CozyAudio.playSfx(AUDIO_PATHS.sfxButtonTap);
        CozyModal.close(false);
    });
}
