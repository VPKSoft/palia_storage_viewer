# Palia Storage Viewer

Palia Storage Viewer shows the items in your Palia storage chests and lockbox as searchable cards, so you can check what you have without walking to your storage in the game.

![The main window with the storage items](main-view.png)

## Reading the storage

1. Start Palia and load into the world with your character.
2. Press **Refresh** in the toolbar, choose **File → Refresh storage**, or press **F5**.

The storage is read only when you ask for it. Read it again whenever you want to see changes made in the game.

If the game is updating the storage while it is read, the app tries again for a moment. If some items still do not load, only the loaded items are updated, the others keep their earlier amounts, and a warning asks you to refresh again.

### When the game is closed

After every complete read, the app saves the storage on your computer. When you start the app, or the game is closed, the latest saved storage is shown with the time it was read. Start Palia and refresh to see the current storage.

## Finding items

![The search box and filters above the items](filters.png)

- **Search** finds items by name, category or description. Small typing mistakes are allowed.
- **Category** limits the items to a category, such as *Fish* or *Furniture*. Choosing a category also shows the items of its sub-categories. Your own categories are listed first with a tag icon; the game categories have a gamepad icon.
- **Storage / Lockbox** shows the items of one place only, or of both.
- **Quality** shows only starred or only normal items. Starred and normal stacks of the same item are shown as separate entries.
- **No-space items** shows or hides the items that do not take space from the storage, such as decor, tints, wallpapers, floors and animal treats. The button is highlighted while they are shown.
- **Sort** orders the items by relevance, amount, name or category.

The line under the filters tells how full the storage and the lockbox are, with the amount of items that do not take space in parentheses, and how many items are shown and their total amount.

## Custom categories

Collect items into categories of your own, such as *Gifts for Hassian* or *To sell*. The items stay in their game categories too, and an item can be in many custom categories.

![Selected items with their custom category tags and the category filter listing a custom category](custom-categories.png)

1. Press **Select** next to the filters. Clicking an item now selects it instead of opening the wiki; press **Select** again, **Done** or **Esc** to stop.
2. Click the items you want, or press **Select all shown** to take every item the search and filters show.
3. Press **Add to category** and choose a category, or **New category...** to create one with a name.

**Remove from category** takes the selected items out of a custom category. A custom category contains the item itself, so its storage and lockbox stacks and its starred and normal stacks all belong to it.

The cards show the custom categories of an item as purple tags. To rename or delete a category, press **Manage categories** in the selection bar or at the bottom of the category filter. Deleting a category does not remove any items. The categories are saved with the preferences.

## Views

Switch between two views with the buttons next to the filters:

- **Card view** shows the image, name, category, description and amount of every item.
- **Icon view** shows only the images and amounts, so many more items fit on the screen.

Click an item to open its page on [paliawiki.org](https://paliawiki.org).

### Grouping by price

The game keeps crafted items, such as cooked dishes, in separate stacks when the ingredients they were made from had a different sell value. The **coins** button in the toolbar chooses how these stacks are shown:

- **Off** (default): the stacks are combined into one entry.
- **On**: every ingredient value has its own entry, and the value is shown on the card. In the icon view, point at the item to see it.

The value is that of the ingredients; the price you get for the item can differ. The choice is remembered, and it does not affect exporting.

## Exporting

Choose **File → Export to JSON...** or press the export button in the toolbar, and pick a file. The file lists every item once with its name, the normal amount (`inventory`) and the starred amount (`starred_inventory`). The storage and the lockbox are combined. The file can be imported into [Game Item Tracker](https://github.com/VPKSoft/game-item-tracker) with **Import amounts**; the amounts are mapped to the *Inventory* counter of the normal and starred variants.

![Exporting the items to a JSON file](export.png)

## Preferences

**File → Preferences** lets you change the language, switch the dark mode on or off, and choose whether the window position and size are remembered (on by default).

## Troubleshooting

| Problem | What to do |
| --- | --- |
| *The Palia client is not running* | Start the game and load into the world before refreshing. |
| The amounts look wrong | Refresh again; the game may have been updating the storage. |
| An item has no image or category | The item is missing from the bundled wiki data. Its name is derived from the game data. |
| Nothing is shown after a game update | The game's memory layout may have changed. Check for a new version under **Help → About**. |

## Safety

The app only **reads** the game's memory. It never changes anything in the game and it reads only your own storage. This is an unofficial fan app and not affiliated with the makers of Palia; use it at your own risk.

Item images and categories come from the Palia Wiki contributors under the CC BY-SA 4.0 license.
