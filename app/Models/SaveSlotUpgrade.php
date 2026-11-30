<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SaveSlotUpgrade extends Model
{
    public $timestamps = false;

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'tier' => 'integer',
        ];
    }
}
