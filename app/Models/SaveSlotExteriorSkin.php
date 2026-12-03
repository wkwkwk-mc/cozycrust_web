<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SaveSlotExteriorSkin extends Model
{
    public $timestamps = false;

    protected $table = 'save_slot_exterior_skins';

    protected $guarded = [];

    /**
     * @return BelongsTo<SaveSlot, $this>
     */
    public function saveSlot(): BelongsTo
    {
        return $this->belongsTo(SaveSlot::class, 'save_slot_id');
    }

    /**
     * @return BelongsTo<ExteriorSkin, $this>
     */
    public function exteriorSkin(): BelongsTo
    {
        return $this->belongsTo(ExteriorSkin::class, 'exterior_skin_id');
    }
}
