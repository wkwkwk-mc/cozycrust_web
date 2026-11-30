<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SaveSlotStaff extends Model
{
    public $timestamps = false;

    protected $table = 'save_slot_staff';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'level' => 'integer',
            'on_shift' => 'boolean',
        ];
    }
}
