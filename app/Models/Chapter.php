<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Chapter extends Model
{
    public $incrementing = false;

    public $timestamps = false;

    protected $primaryKey = 'chapter_number';

    protected $keyType = 'int';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'chapter_number' => 'integer',
            'start_day' => 'integer',
            'end_day' => 'integer',
            'reward_coins' => 'integer',
            'reward_gems' => 'integer',
        ];
    }

    /**
     * @return HasMany<StoryBeat, $this>
     */
    public function beats(): HasMany
    {
        return $this->hasMany(StoryBeat::class, 'chapter_number', 'chapter_number')
            ->orderBy('sort_order');
    }
}
