<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SaveSlotCharacterAffinity extends Model
{
    public $timestamps = false;

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'points' => 'integer',
            'keepsake_unlocked' => 'boolean',
            'signature_unlocked' => 'boolean',
        ];
    }
}
