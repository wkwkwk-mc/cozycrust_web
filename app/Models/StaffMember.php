<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class StaffMember extends Model
{
    public $incrementing = false;

    public $timestamps = false;

    protected $keyType = 'string';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'unlock_day' => 'integer',
            'hire_coins' => 'integer',
            'hire_gems' => 'integer',
            'upgrade_costs_json' => 'array',
            'level_perks_json' => 'array',
            'sort_order' => 'integer',
        ];
    }
}
