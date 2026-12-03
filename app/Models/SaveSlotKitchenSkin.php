<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SaveSlotKitchenSkin extends Model
{
    public $timestamps = false;

    protected $table = 'save_slot_kitchen_skins';

    protected $guarded = [];

    /**
     * @return BelongsTo<SaveSlot, $this>
     */
    public function saveSlot(): BelongsTo
    {
        return $this->belongsTo(SaveSlot::class, 'save_slot_id');
    }

    /**
     * @return BelongsTo<KitchenSkin, $this>
     */
    public function kitchenSkin(): BelongsTo
    {
        return $this->belongsTo(KitchenSkin::class, 'kitchen_skin_id');
    }
}
