<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SaveSlotGardenPlot extends Model
{
    public $timestamps = false;

    protected $table = 'save_slot_garden_plots';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'plot_index' => 'integer',
            'growth_stage' => 'integer',
            'last_watered_day' => 'integer',
            'last_watered_at' => 'datetime',
            'harvest_count' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<SaveSlot, $this>
     */
    public function saveSlot(): BelongsTo
    {
        return $this->belongsTo(SaveSlot::class, 'save_slot_id');
    }
}
