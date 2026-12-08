package model

import (
	_ "embed"

	"gorm.io/gorm/clause"
)

// All model catalog entries share one document in the existing options table.
const modelDocumentationKey = "UnifiedAPIDocumentation"

//go:embed content/aladdin-api.md
var defaultModelDocumentation string

func GetModelDocumentation() (string, error) {
	var option Option
	result := DB.Where(&Option{Key: modelDocumentationKey}).Limit(1).Find(&option)
	if result.Error != nil {
		return "", result.Error
	}
	// Only an unpublished document uses the bundled guide. Preserve admin edits,
	// including an intentionally empty document, across application upgrades.
	if result.RowsAffected == 0 {
		return defaultModelDocumentation, nil
	}
	return option.Value, nil
}

func SaveModelDocumentation(content string) error {
	option := Option{
		Key:   modelDocumentationKey,
		Value: content,
	}
	return DB.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "key"}},
		DoUpdates: clause.AssignmentColumns([]string{"value"}),
	}).Create(&option).Error
}
