<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SaveSlotAchievement extends Model
{
    public $timestamps = false;

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'claimed_stage' => 'integer',
        ];
    }
}
